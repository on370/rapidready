import { useState, useEffect, useRef, useMemo } from "react";
import { useTranslation } from "react-i18next";
import { useSettingsStore } from "../../../stores/settingsStore";
import { Bookmark, ChevronDown, Plus, HardDrive, Folder, ChevronRight, FolderOpen, Sparkles, Loader2, Camera, RefreshCw, Images, Zap, AlertTriangle, Trash2, Clock } from "lucide-react";
import { open, ask } from '@tauri-apps/plugin-dialog';
import { invoke } from '@tauri-apps/api/core';
import { useLibraryStore, LibraryImage } from "../../../stores/libraryStore";
import { useDialogStore } from "../../../stores/dialogStore";
import { useToastStore } from "../../../stores/toastStore";
import { normalizePath, normalizeSlash, foldPathCase } from "../../../utils/image";
import { FolderContextMenu } from "./components/FolderContextMenu";
import { LastImportContextMenu } from "./components/LastImportContextMenu";
import { NewFolderModal } from "./components/NewFolderModal";
import { RenameFolderModal } from "./components/RenameFolderModal";
import { CollectionsTree, CollectionsTreeRef } from "./components/CollectionsTree";
import { BrowseBySection } from "./components/BrowseBySection";
import { TempLocationCollectionsModal } from "./components/TempLocationCollectionsModal";
import { useCollectionsStore, findAlbumById, countCollectionsInLibrary } from "../../../stores/collectionsStore";

// Folder Tree node definition (folders only, no leaf file clutter)
export type TreeNode = {
  name: string;
  path: string;
  fileCount: number;
  children: { [key: string]: TreeNode };
};

// Helper to build a clean folder tree from flat image paths and extra empty folders
function buildTree(images: LibraryImage[], rootPath: string, allFolders: Set<string> = new Set()): TreeNode {
  const normRoot = normalizeSlash(rootPath);
  const normRootKey = foldPathCase(normRoot);
  const root: TreeNode = { name: "Root", path: normRoot, fileCount: 0, children: {} };
  const rootLen = normRoot.length;
  
  // 1. Insert all known directories (discovered from disk or created dynamically)
  for (const folder of allFolders) {
    const normF = normalizeSlash(folder);
    if (!foldPathCase(normF).startsWith(normRootKey)) continue;
    if (normF.length === rootLen) continue; // Skip root itself
    let relPath = normF.substring(rootLen);
    if (relPath.charCodeAt(0) === 47 /* '/' */) relPath = relPath.substring(1);
    const parts = relPath.split('/').filter(Boolean);
    let current = root;
    let currentPath = normRoot;
    for (let i = 0; i < parts.length; i++) {
      const part = parts[i];
      const key = foldPathCase(part);
      let child = current.children[key];
      if (!child) {
        child = {
          name: part,
          path: currentPath + '/' + part,
          fileCount: 0,
          children: {}
        };
        current.children[key] = child;
      } else {
        // Upgrade casing if new name has uppercase/mixed-case letters and existing is all lowercase
        if (part !== part.toLowerCase() && child.name === child.name.toLowerCase()) {
          child.name = part;
          child.path = currentPath + '/' + part;
        }
      }
      current = child;
      currentPath = child.path;
    }
  }

  // 2. Insert images and calculate counts for all ancestor folders
  for (let idx = 0; idx < images.length; idx++) {
    const normImgPath = normalizeSlash(images[idx].path);
    if (!foldPathCase(normImgPath).startsWith(normRootKey)) continue;
    root.fileCount++;
    
    let relPath = normImgPath.substring(rootLen);
    if (relPath.charCodeAt(0) === 47 /* '/' */) relPath = relPath.substring(1);
    
    const parts = relPath.split('/').filter(Boolean);
    if (parts.length <= 1) continue; // File directly in root folder
    
    let current = root;
    let currentPath = normRoot;
    const end = parts.length - 1;
    for (let i = 0; i < end; i++) {
      const part = parts[i];
      const key = foldPathCase(part);
      let child = current.children[key];
      if (!child) {
        child = {
          name: part,
          path: currentPath + '/' + part,
          fileCount: 0,
          children: {}
        };
        current.children[key] = child;
      } else {
        // Real image file on disk has authoritative folder name
        if (child.fileCount === 0 || (part !== part.toLowerCase() && child.name === child.name.toLowerCase())) {
          child.name = part;
          child.path = currentPath + '/' + part;
        }
      }
      current = child;
      current.fileCount++;
      currentPath = child.path;
    }
  }
  
  return root;
}

// Helper to recursively collect a node's path and all of its descendants
export function collectAllFolderPaths(node: TreeNode): string[] {
  const result: string[] = [normalizePath(node.path)];
  for (const child of Object.values(node.children)) {
    result.push(...collectAllFolderPaths(child));
  }
  return result;
}

// Helper to get all currently visible tree nodes in linear display order
export function getVisibleTreeNodes(
  root: TreeNode,
  expandedMap: Record<string, boolean>
): TreeNode[] {
  const visible: TreeNode[] = [];
  function traverse(node: TreeNode, depth: number) {
    visible.push(node);
    const isExplicitlySet = expandedMap[node.path] !== undefined;
    const isOpen = isExplicitlySet ? expandedMap[node.path] : depth < 3;
    if (isOpen) {
      const sortedChildren = Object.values(node.children).sort((a, b) => a.name.localeCompare(b.name));
      for (const child of sortedChildren) {
        traverse(child, depth + 1);
      }
    }
  }
  const topChildren = Object.values(root.children).sort((a, b) => a.name.localeCompare(b.name));
  for (const child of topChildren) {
    traverse(child, 0);
  }
  return visible;
}

export function getTopLevelSelectedPaths(paths: Set<string>): string[] {
  const result: string[] = [];
  for (const p of paths) {
    let hasAncestor = false;
    let cur = p;
    while (true) {
      const slash = cur.lastIndexOf('/');
      if (slash <= 0) break;
      cur = cur.substring(0, slash);
      if (paths.has(cur)) {
        hasAncestor = true;
        break;
      }
    }
    if (!hasAncestor) {
      result.push(p);
    }
  }
  return result;
}

export function findNodeInTree(root: TreeNode, targetNormPath: string): TreeNode | null {
  if (normalizePath(root.path) === targetNormPath) return root;
  for (const child of Object.values(root.children)) {
    const found = findNodeInTree(child, targetNormPath);
    if (found) return found;
  }
  return null;
}

interface TreeViewProps {
  node: TreeNode;
  depth?: number;
  rootFolder: string;
  expandedMap: Record<string, boolean>;
  selectedFolderPaths: Set<string>;
  ancestorFolderPaths: Set<string>;
  onToggleExpand: (path: string, nextState: boolean) => void;
  onContextMenu: (e: React.MouseEvent, node: TreeNode) => void;
  onFolderClick: (e: React.MouseEvent, node: TreeNode) => void;
}

function TreeView({ 
  node, 
  depth = 0, 
  rootFolder,
  expandedMap,
  selectedFolderPaths,
  ancestorFolderPaths,
  onToggleExpand,
  onContextMenu,
  onFolderClick
}: TreeViewProps) {
  const { t } = useTranslation('library');
  const { activeImageFolder, isViewingLastImport, stagedDeleteFolderPaths } = useLibraryStore();
  const activeCollectionId = useCollectionsStore((s) => s.activeCollectionId);
  const isStaged = stagedDeleteFolderPaths.has(normalizeSlash(node.path));
  
  const isExplicitlySet = expandedMap[node.path] !== undefined;
  const isOpen = isExplicitlySet ? expandedMap[node.path] : depth < 3;

  const normNodePath = normalizePath(node.path);
  const normImageFolder = normalizePath(activeImageFolder);

  const isCollectionOrImportActive = !!activeCollectionId || isViewingLastImport;
  const isDirectlySelected = !isCollectionOrImportActive && selectedFolderPaths.has(normNodePath);
  const isCollapsedAncestorOfSelected = !isCollectionOrImportActive && !isOpen && ancestorFolderPaths.has(normNodePath);
  const hasSelectedHighlight = isDirectlySelected || isCollapsedAncestorOfSelected;

  const isExactImageLocation = !!normImageFolder && normImageFolder === normNodePath;
  const isAncestorOfImage = !!normImageFolder && !isExactImageLocation && normImageFolder.startsWith(normNodePath + '/');

  // The camera indicator and active photo highlighting are shown on:
  // 1. The exact folder containing the photo (if reached), OR
  // 2. An ancestor folder IF that ancestor is currently collapsed (!isOpen),
  //    meaning the photo's actual subfolder is hidden inside it and bubbles up here!
  const showsImageBadge = !isCollectionOrImportActive && (isExactImageLocation || (isAncestorOfImage && !isOpen));

  // Auto-expand tree branch leading to the active photo when navigating to a new photo / folder
  useEffect(() => {
    if (isAncestorOfImage && !isOpen) {
      onToggleExpand(node.path, true);
    }
  }, [normImageFolder]);

  const childNodes = Object.values(node.children).sort((a, b) => a.name.localeCompare(b.name));

  // Distinct visual styling for folder selection vs. photo location
  let containerStyle = "hover:bg-app-hover text-txt-secondary";
  if (hasSelectedHighlight && showsImageBadge) {
    containerStyle = "bg-accent/20 text-accent font-semibold";
  } else if (hasSelectedHighlight) {
    containerStyle = "bg-accent/15 text-accent font-semibold";
  } else if (showsImageBadge) {
    containerStyle = "bg-amber-400/10 text-txt-primary font-medium";
  }

  return (
    <div className="space-y-0.5">
      <div 
        data-folder-path={normNodePath}
        className={`flex items-center gap-1.5 py-1 px-2 rounded-lg transition-colors cursor-pointer text-left ${containerStyle}`}
        style={{ paddingLeft: `${depth * 12 + 4}px` }}
        onClick={(e) => {
          onFolderClick(e, node);
        }}
        onContextMenu={(e) => {
          e.preventDefault();
          e.stopPropagation();
          onContextMenu(e, node);
        }}
      >
        <div 
          onClick={(e) => { 
            e.stopPropagation(); 
            if (childNodes.length > 0) onToggleExpand(node.path, !isOpen); 
          }} 
          className={`p-0.5 rounded cursor-pointer ${childNodes.length > 0 ? 'hover:bg-hi-10' : 'opacity-0 pointer-events-none'}`}
        >
          {isOpen ? <ChevronDown className="w-3.5 h-3.5 text-txt-tertiary" /> : <ChevronRight className="w-3.5 h-3.5 text-txt-tertiary" />}
        </div>
        
        {isOpen ? (
          <FolderOpen className={`w-3.5 h-3.5 ${hasSelectedHighlight ? 'text-accent' : showsImageBadge ? 'text-amber-400' : 'text-warning/70'}`} />
        ) : (
          <Folder className={`w-3.5 h-3.5 ${hasSelectedHighlight ? 'text-accent' : showsImageBadge ? 'text-amber-400' : 'text-warning/70'}`} />
        )}
        
        <span 
          className={`text-xs truncate flex-1 ${
            isStaged
              ? 'line-through text-danger/80'
              : hasSelectedHighlight 
              ? 'text-accent font-semibold' 
              : showsImageBadge 
              ? 'text-txt-primary font-medium' 
              : 'text-txt-secondary'
          }`} 
          title={node.name}
        >
          {node.name}
        </span>

        {isStaged && (
          <span 
            className="flex items-center gap-0.5 px-1.5 py-0.5 rounded text-[9px] font-mono font-bold bg-danger/15 text-danger border border-danger/30 flex-shrink-0" 
            title={t('folderMenu.stagedBadge', 'Zum Löschen vorgemerkt')}
          >
            <Trash2 className="w-2.5 h-2.5" />
            <span>X</span>
          </span>
        )}

        {showsImageBadge && (
          <span 
            title={isExactImageLocation 
              ? t('sidebar.exactLocationTooltip', { defaultValue: 'Enthält das aktuell ausgewählte Foto' }) 
              : t('sidebar.ancestorLocationTooltip', { defaultValue: 'Enthält Unterordner mit dem aktuell ausgewählten Foto' })
            } 
            className="flex items-center flex-shrink-0"
          >
            <Camera 
              className={`w-3 h-3 animate-pulse ${hasSelectedHighlight ? 'text-accent' : 'text-amber-400'}`} 
            />
          </span>
        )}

        <span className="text-[10px] text-txt-tertiary ml-auto font-mono flex-shrink-0">
          ({node.fileCount})
        </span>
      </div>
      
      {isOpen && childNodes.length > 0 && (
        <div className="space-y-0.5">
          {childNodes.map((child) => (
            <TreeView 
              key={child.path} 
              node={child} 
              depth={depth + 1} 
              rootFolder={rootFolder} 
              expandedMap={expandedMap}
              selectedFolderPaths={selectedFolderPaths}
              ancestorFolderPaths={ancestorFolderPaths}
              onToggleExpand={onToggleExpand}
              onContextMenu={onContextMenu}
              onFolderClick={onFolderClick}
            />
          ))}
        </div>
      )}
    </div>
  );
}

export function LibraryLeftSidebar() {
  const { t } = useTranslation('library');
  const { lastLibraryPath, setLastLibraryPath, locations, addLocation, recentPaths, addRecentPath } = useSettingsStore();
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const [collectionsOpen, setCollectionsOpen] = useState(true);
  const [libraryOpen, setLibraryOpen] = useState(true);
  const [scanMenuOpen, setScanMenuOpen] = useState(false);
  const [showRebuildConfirm, setShowRebuildConfirm] = useState(false);
  const collectionsTreeRef = useRef<CollectionsTreeRef>(null);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)) {
        return;
      }
      if (e.key === 'F5') {
        e.preventDefault();
        if (e.shiftKey) {
          useLibraryStore.getState().reconcileArchiveDelta();
        } else {
          useLibraryStore.getState().reconcileActiveFolder();
        }
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);
  
  const rootPath = useLibraryStore((s) => s.rootPath);
  const activeFolderPath = useLibraryStore((s) => s.activeFolderPath);
  const imageCount = useLibraryStore((s) => s.images.length);
  const selectedFolderPaths = useLibraryStore((s) => s.selectedFolderPaths);
  const discoveredFolders = useLibraryStore((s) => s.discoveredFolders);
  const stagedDeleteFolderPaths = useLibraryStore((s) => s.stagedDeleteFolderPaths);
  const stageFoldersForDeletion = useLibraryStore((s) => s.stageFoldersForDeletion);
  const unstageFoldersForDeletion = useLibraryStore((s) => s.unstageFoldersForDeletion);
  const scanState = useLibraryStore((s) => s.scanState);
  const lastImportPaths = useLibraryStore((s) => s.lastImportPaths);
  const isViewingLastImport = useLibraryStore((s) => s.isViewingLastImport);
  const setIsViewingLastImport = useLibraryStore((s) => s.setIsViewingLastImport);
  const isLoading = useLibraryStore((s) => s.isLoading);
  const isFullyIndexed = useLibraryStore((s) => s.isFullyIndexed);
  const isArchiveOffline = useLibraryStore((s) => s.isArchiveOffline);
  const loadArchive = useLibraryStore((s) => s.loadArchive);
  const activeImageFolder = useLibraryStore((s) => s.activeImageFolder);

  const isCurrentRootInLocations = useMemo(() => {
    if (!rootPath) return true;
    const normRoot = normalizePath(rootPath);
    return locations.some((l) => normalizePath(l.path) === normRoot);
  }, [rootPath, locations]);

  const tempRecentPaths = useMemo(() => {
    const locationNorms = new Set(locations.map((l) => normalizePath(l.path)));
    const seen = new Set<string>();
    const result: string[] = [];
    for (const p of recentPaths) {
      const norm = normalizePath(p);
      if (locationNorms.has(norm) || seen.has(norm)) continue;
      seen.add(norm);
      result.push(p);
      if (result.length >= 5) break;
    }
    return result;
  }, [recentPaths, locations]);

  const activeCollectionId = useCollectionsStore((s) => s.activeCollectionId);
  const selectCollection = useCollectionsStore((s) => s.selectCollection);
  const loadCollections = useCollectionsStore((s) => s.loadCollections);
  const collectionsTree = useCollectionsStore((s) => s.collectionsTree);
  const addToCollection = useCollectionsStore((s) => s.addToCollection);
  const createCollection = useCollectionsStore((s) => s.createCollection);
  const pruneCollectionsByLibrary = useCollectionsStore((s) => s.pruneCollectionsByLibrary);

  const normRoot = rootPath ? normalizePath(rootPath) : null;
  const isSubfolderSelected = useMemo(() => {
    if (selectedFolderPaths && selectedFolderPaths.size > 0) {
      if (selectedFolderPaths.size === 1 && normRoot && selectedFolderPaths.has(normRoot)) {
        return false;
      }
      return true;
    }
    if (activeFolderPath && normRoot && normalizePath(activeFolderPath) !== normRoot) {
      return true;
    }
    return false;
  }, [selectedFolderPaths, activeFolderPath, normRoot]);

  const isEntireArchiveActive = !activeCollectionId && !isViewingLastImport && !isSubfolderSelected && !!rootPath;

  const handleSelectEntireArchive = () => {
    selectCollection(null);
    setIsViewingLastImport(false);
    useLibraryStore.getState().setActiveFolderPath(rootPath || null);
    useLibraryStore.getState().setSelectedFolderPaths(new Set());
  };

  useEffect(() => {
    loadCollections();
  }, [loadCollections]);

  const ancestorFolderPaths = useMemo<Set<string>>(() => {
    const ancestors = new Set<string>();
    if (!selectedFolderPaths || selectedFolderPaths.size === 0) return ancestors;
    for (const folder of selectedFolderPaths) {
      let cur = folder;
      while (true) {
        const slash = cur.lastIndexOf('/');
        if (slash <= 0) break;
        cur = cur.substring(0, slash);
        if (ancestors.has(cur)) break;
        ancestors.add(cur);
      }
    }
    return ancestors;
  }, [selectedFolderPaths]);

  const loadFolder = async (path: string) => {
    selectCollection(null);
    setLastLibraryPath(path);
    await loadArchive(path, false);
  };

  const [tempLocationDialog, setTempLocationDialog] = useState<{
    isOpen: boolean;
    tempPath: string;
    targetPath: string;
    folderName: string;
    collectionsCount: number;
  } | null>(null);

  const handleSaveTempAsLocation = () => {
    if (!tempLocationDialog) return;
    const { tempPath, targetPath, folderName } = tempLocationDialog;
    addLocation({
      id: Date.now().toString(),
      name: folderName,
      path: tempPath,
    });
    useToastStore.getState().showSuccess(
      t('collections.savedAsLocationSuccess', {
        name: folderName,
        defaultValue: `„${folderName}“ als Bibliothek gespeichert.`,
      })
    );
    setTempLocationDialog(null);
    loadFolder(targetPath);
  };

  const handleDiscardTempCollections = async () => {
    if (!tempLocationDialog) return;
    const { tempPath, targetPath } = tempLocationDialog;
    try {
      await pruneCollectionsByLibrary(tempPath);
    } catch (err) {
      console.error('Failed to discard temp collections:', err);
    }
    setTempLocationDialog(null);
    loadFolder(targetPath);
  };

  const handleCancelTempDialog = () => {
    setTempLocationDialog(null);
  };

  const handleFolderChange = async (newPath: string) => {
    if (rootPath && normalizePath(newPath) === normalizePath(rootPath)) {
      return;
    }

    const { scanState: curScanState, pauseScan, resumeScan, cancelScan, scanProgress, images } = useLibraryStore.getState();

    // If an archive scan is actively running, pause and ask the user
    if (curScanState === 'scanning' || curScanState === 'connecting') {
      pauseScan();

      const currentName = rootPath ? (normalizeSlash(rootPath).split('/').pop() || rootPath) : '';
      const newName = normalizeSlash(newPath).split('/').pop() || newPath;
      const count = scanProgress?.files_found ?? images.length;
      const formattedCount = count.toLocaleString();

      const confirmed = await ask(
        t('dialog.switchFolderMessage', {
          current: currentName,
          count: formattedCount,
          newFolder: newName,
          defaultValue: `Die Indexierung von "${currentName}" läuft noch (${formattedCount} Fotos geladen).\n\nMöchtest du den aktuellen Scan abbrechen und zu "${newName}" wechseln?`
        }),
        {
          title: t('dialog.switchFolderTitle', { defaultValue: 'Ordner wechseln?' }),
          kind: 'warning',
          okLabel: t('dialog.switchFolderConfirm', { defaultValue: 'Ja, abbrechen & wechseln' }),
          cancelLabel: t('dialog.switchFolderCancel', { defaultValue: 'Nein, hier bleiben' }),
        }
      );

      if (!confirmed) {
        // User wants to stay: resume scan!
        resumeScan();
        return;
      }

      // User confirmed: cancel active scan
      cancelScan();
    }

    // Guard against leaving temporary locations with curated collections
    const isCurrentTemp = Boolean(
      rootPath && !locations.some((loc) => normalizePath(loc.path) === normalizePath(rootPath))
    );
    const tempCollectionsCount =
      rootPath && isCurrentTemp ? countCollectionsInLibrary(collectionsTree, rootPath) : 0;

    if (rootPath && isCurrentTemp && tempCollectionsCount > 0) {
      const currentFolderName = normalizeSlash(rootPath).split('/').pop() || rootPath;
      setTempLocationDialog({
        isOpen: true,
        tempPath: rootPath,
        targetPath: newPath,
        folderName: currentFolderName,
        collectionsCount: tempCollectionsCount,
      });
      return;
    }

    loadFolder(newPath);
  };

  // Auto-load last library on mount if nothing is loaded
  useEffect(() => {
    if (!rootPath && lastLibraryPath) {
      // Nur automatisch laden, wenn lastLibraryPath entweder in locations existiert
      // oder locations noch komplett leer ist (Erstnutzung)
      const normLast = normalizePath(lastLibraryPath);
      const isKnownLocation = locations.some(l => {
        const normLoc = normalizePath(l.path);
        return normLast === normLoc || normLast.startsWith(normLoc + '/');
      });
      if (isKnownLocation) {
        loadFolder(lastLibraryPath);
      } else if (locations.length > 0) {
        loadFolder(locations[0].path);
      } else {
        setLastLibraryPath(null);
      }
    }
  }, []);

  const [expandedMap, setExpandedMap] = useState<Record<string, boolean>>({});
  const [extraFolders, setExtraFolders] = useState<Set<string>>(new Set());

  // Clean up extraFolders whenever discoveredFolders changes
  useEffect(() => {
    setExtraFolders(prev => {
      if (prev.size === 0) return prev;
      const discoveredNorm = new Set(Array.from(discoveredFolders).map(p => normalizePath(p)));
      let changed = false;
      const next = new Set<string>();
      for (const p of prev) {
        if (discoveredNorm.has(normalizePath(p))) {
          next.add(p);
        } else {
          changed = true;
        }
      }
      return changed ? next : prev;
    });
  }, [discoveredFolders]);
  const [contextMenu, setContextMenu] = useState<{
    x: number;
    y: number;
    node: TreeNode;
    isMultiSelect: boolean;
    folderCount: number;
    topSelectedPaths: string[];
    allSelectedFolderPaths: string[];
    totalPhotoCount: number;
    rejectedPhotoCount: number;
    hasChildren: boolean;
  } | null>(null);
  const [newFolderModal, setNewFolderModal] = useState<{
    parentPath: string;
    parentName: string;
  } | null>(null);
  const [renameFolderModal, setRenameFolderModal] = useState<{
    path: string;
    name: string;
  } | null>(null);
  const [lastImportMenu, setLastImportMenu] = useState<{ x: number; y: number } | null>(null);

  const handleAddToCollectionFromLastImport = async (albumId: string) => {
    try {
      await addToCollection(albumId, lastImportPaths);
      const album = findAlbumById(collectionsTree, albumId);
      useToastStore.getState().showSuccess(
        t('collections.addedCount', {
          count: lastImportPaths.length,
          name: album?.name || '',
          defaultValue: `${lastImportPaths.length} Foto(s) zu „${album?.name || ''}“ hinzugefügt.`,
        })
      );
    } catch (err) {
      console.error('Failed to add last import to collection:', err);
      useToastStore.getState().showError(String(err));
    }
  };

  const handleCreateCollectionAndAddFromLastImport = async (name: string) => {
    try {
      const created = await createCollection(name, null, false);
      if (created) {
        await addToCollection(created.id, lastImportPaths);
      }
      useToastStore.getState().showSuccess(
        t('collections.addedCount', {
          count: lastImportPaths.length,
          name,
          defaultValue: `${lastImportPaths.length} Foto(s) zu „${name}“ hinzugefügt.`,
        })
      );
    } catch (err) {
      console.error('Failed to create collection and add last import:', err);
      useToastStore.getState().showError(String(err));
    }
  };

  const handleToggleExpand = (path: string, nextState: boolean) => {
    setExpandedMap(prev => ({ ...prev, [path]: nextState }));
  };

  const [tree, setTree] = useState<TreeNode | null>(() => {
    const store = useLibraryStore.getState();
    if (!store.rootPath) return null;
    const allKnown = store.discoveredFolders;
    return (store.images.length > 0 || allKnown.size > 0) ? buildTree(store.images, store.rootPath, allKnown) : null;
  });

  // Auto-expand ancestor folders when activeFolderPath is restored or selected
  useEffect(() => {
    if (!activeFolderPath || !tree) return;
    const targetNorm = normalizePath(activeFolderPath);
    const ancestors: string[] = [];
    const findAncestors = (node: TreeNode): boolean => {
      if (normalizePath(node.path) === targetNorm) {
        return true;
      }
      for (const child of Object.values(node.children)) {
        if (findAncestors(child)) {
          ancestors.push(node.path);
          return true;
        }
      }
      return false;
    };
    if (findAncestors(tree) && ancestors.length > 0) {
      setExpandedMap((prev) => {
        let changed = false;
        const next = { ...prev };
        for (const p of ancestors) {
          if (next[p] !== true) {
            next[p] = true;
            changed = true;
          }
        }
        return changed ? next : prev;
      });
    }
  }, [activeFolderPath, tree]);
  const lastTreeUpdateRef = useRef<number>(0);
  const throttleTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Clean up throttle timer on unmount
  useEffect(() => {
    return () => {
      if (throttleTimerRef.current) {
        clearTimeout(throttleTimerRef.current);
        throttleTimerRef.current = null;
      }
    };
  }, []);

  const updateTreeNow = () => {
    const store = useLibraryStore.getState();
    if (rootPath) {
      const allKnown = store.discoveredFolders;
      setTree(buildTree(store.images, rootPath, allKnown));
    }
    lastTreeUpdateRef.current = Date.now();
  };

  const handleContextMenu = (e: React.MouseEvent, node: TreeNode) => {
    const normNode = normalizePath(node.path);
    const store = useLibraryStore.getState();
    const currentSelected = store.selectedFolderPaths;
    const allImages = store.images;

    let effectiveSelected: Set<string>;

    if (!currentSelected || !currentSelected.has(normNode)) {
      // Right-clicked outside current selection -> select ONLY this folder and subtree
      selectCollection(null);
      setIsViewingLastImport(false);
      const subtree = collectAllFolderPaths(node);
      effectiveSelected = new Set(subtree);
      store.setSelectedFolderPaths(effectiveSelected, node.path);
      lastClickedFolderRef.current = normNode;
    } else {
      // Right-clicked inside existing selection -> preserve active selection
      effectiveSelected = currentSelected;
    }

    const topPaths = getTopLevelSelectedPaths(effectiveSelected);
    const isMultiSelect = topPaths.length > 1;

    // Count photos and rejected photos belonging to any folder in effectiveSelected
    let totalPhotoCount = 0;
    let rejectedPhotoCount = 0;
    for (const img of allImages) {
      const p = normalizePath(img.path);
      const lastSlash = p.lastIndexOf('/');
      const dir = lastSlash > 0 ? p.substring(0, lastSlash) : p;
      if (effectiveSelected.has(dir)) {
        totalPhotoCount++;
        if (img.culling.flag === -1) {
          rejectedPhotoCount++;
        }
      }
    }

    // Check if any selected folder has children
    let anyHasChildren = false;
    if (tree) {
      if (isMultiSelect) {
        anyHasChildren = topPaths.some(p => {
          const n = findNodeInTree(tree, p);
          return n ? Object.keys(n.children).length > 0 : false;
        });
      } else {
        const n = findNodeInTree(tree, topPaths[0] || normNode);
        anyHasChildren = n ? Object.keys(n.children).length > 0 : Object.keys(node.children).length > 0;
      }
    } else {
      anyHasChildren = Object.keys(node.children).length > 0;
    }

    setContextMenu({
      x: e.clientX,
      y: e.clientY,
      node,
      isMultiSelect,
      folderCount: topPaths.length,
      topSelectedPaths: topPaths,
      allSelectedFolderPaths: Array.from(effectiveSelected),
      totalPhotoCount: isMultiSelect ? totalPhotoCount : node.fileCount,
      rejectedPhotoCount,
      hasChildren: anyHasChildren,
    });
  };

  useEffect(() => {
    if (!rootPath) {
      if (throttleTimerRef.current) {
        clearTimeout(throttleTimerRef.current);
        throttleTimerRef.current = null;
      }
      setTree(null);
      return;
    }

    // If not actively scanning (e.g. idle, paused, stopped, completed), update immediately
    if (scanState !== 'scanning' && scanState !== 'connecting') {
      if (throttleTimerRef.current) {
        clearTimeout(throttleTimerRef.current);
        throttleTimerRef.current = null;
      }
      updateTreeNow();
      return;
    }

    // While scanning: throttle tree updates to at most once every 1200ms
    const now = Date.now();
    const timeSinceLast = now - lastTreeUpdateRef.current;
    if (timeSinceLast >= 1200) {
      if (throttleTimerRef.current) {
        clearTimeout(throttleTimerRef.current);
        throttleTimerRef.current = null;
      }
      updateTreeNow();
    } else if (!throttleTimerRef.current) {
      throttleTimerRef.current = setTimeout(() => {
        throttleTimerRef.current = null;
        updateTreeNow();
      }, Math.max(50, 1200 - timeSinceLast));
    }
  }, [rootPath, imageCount, scanState, extraFolders, discoveredFolders]);

  const handleShowInFinder = async (paths: string[]) => {
    try {
      if (paths.length <= 1) {
        await invoke('show_in_finder', { path: paths[0] });
      } else {
        await invoke('show_in_finder_batch', { paths });
      }
    } catch (err) {
      console.error('Failed to reveal in Finder/Explorer:', err);
      useToastStore.getState().showError(t('folderMenu.showInFinder', 'Im Finder anzeigen') + ': ' + err);
    }
  };

  const lastClickedFolderRef = useRef<string | null>(null);

  useEffect(() => {
    const handleStepFolder = (e: Event) => {
      const customEvent = e as CustomEvent<{ delta: -1 | 1 }>;
      const delta = customEvent.detail?.delta;
      if (!delta || !tree) return;

      const libState = useLibraryStore.getState();
      const colState = useCollectionsStore.getState();
      if (colState.activeCollectionId || libState.isViewingLastImport) return;

      // Nur sichtbare Ordner mit mindestens 1 Bild berücksichtigen, damit die Loupe-Ansicht
      // nicht durch einen leeren Ordner (displayedImages.length === 0) automatisch beendet wird!
      const visibleNodes = getVisibleTreeNodes(tree, expandedMap).filter(n => n.fileCount > 0);
      if (visibleNodes.length === 0) return;

      // Aktuell primär gewählten Ordner bestimmen
      const topSelected = getTopLevelSelectedPaths(libState.selectedFolderPaths);
      const currentNorm =
        (lastClickedFolderRef.current && libState.selectedFolderPaths.has(lastClickedFolderRef.current)
          ? lastClickedFolderRef.current
          : topSelected[0]) ||
        (libState.activeFolderPath ? normalizePath(libState.activeFolderPath) : null) ||
        (libState.activeImageFolder ? normalizePath(libState.activeImageFolder) : null);

      const currentIdx = currentNorm
        ? visibleNodes.findIndex(n => normalizePath(n.path) === currentNorm)
        : -1;

      let targetIdx: number;
      if (currentIdx === -1) {
        targetIdx = delta > 0 ? 0 : visibleNodes.length - 1;
      } else {
        targetIdx = Math.max(0, Math.min(visibleNodes.length - 1, currentIdx + delta));
        if (targetIdx === currentIdx) return; // Bereits am oberen/unteren Ende
      }

      const targetNode = visibleNodes[targetIdx];
      const normTarget = normalizePath(targetNode.path);
      const subtreePaths = collectAllFolderPaths(targetNode);

      libState.setSelectedFolderPaths(new Set(subtreePaths), targetNode.path);
      lastClickedFolderRef.current = normTarget;

      // Ordner im Sidebar-Tree sanft ins Sichtfeld scrollen
      requestAnimationFrame(() => {
        const escaped = typeof CSS !== 'undefined' && CSS.escape ? CSS.escape(normTarget) : normTarget.replace(/"/g, '\\"');
        const el = document.querySelector(`[data-folder-path="${escaped}"]`);
        el?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
      });
    };

    window.addEventListener('rapidready:step-folder', handleStepFolder);
    return () => window.removeEventListener('rapidready:step-folder', handleStepFolder);
  }, [tree, expandedMap]);

  useEffect(() => {
    if (!activeImageFolder || activeCollectionId || isViewingLastImport) return;
    const normTarget = normalizePath(activeImageFolder);
    // Kurz warten (60ms), damit TreeView evtl. eingeklappte Elternordner zuerst aufklappen kann
    const timer = setTimeout(() => {
      const escaped =
        typeof CSS !== 'undefined' && CSS.escape
          ? CSS.escape(normTarget)
          : normTarget.replace(/"/g, '\\"');
      const el = document.querySelector(`[data-folder-path="${escaped}"]`);
      el?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    }, 60);
    return () => clearTimeout(timer);
  }, [activeImageFolder, activeCollectionId, isViewingLastImport]);

  const handleFolderClick = (e: React.MouseEvent, node: TreeNode) => {
    selectCollection(null);
    setIsViewingLastImport(false);
    const normNode = normalizePath(node.path);
    const subtreePaths = collectAllFolderPaths(node);

    // 1. Shift-Click: Range Selection in visible tree
    if (e.shiftKey && tree) {
      const visibleNodes = getVisibleTreeNodes(tree, expandedMap);
      const anchor = lastClickedFolderRef.current;
      const startIdx = anchor ? visibleNodes.findIndex(n => normalizePath(n.path) === anchor) : -1;
      const endIdx = visibleNodes.findIndex(n => normalizePath(n.path) === normNode);

      if (startIdx !== -1 && endIdx !== -1) {
        const min = Math.min(startIdx, endIdx);
        const max = Math.max(startIdx, endIdx);
        const nextSelected = new Set(selectedFolderPaths);
        for (let i = min; i <= max; i++) {
          const paths = collectAllFolderPaths(visibleNodes[i]);
          for (const p of paths) nextSelected.add(p);
        }
        useLibraryStore.getState().setSelectedFolderPaths(nextSelected, node.path);
        lastClickedFolderRef.current = normNode;
        return;
      }
    }

    // 2. Cmd-Click / Ctrl-Click: Toggle Selection (Top-level or Subfolder)
    if (e.metaKey || e.ctrlKey) {
      const isCurrentlySelected = selectedFolderPaths.has(normNode);
      const nextSelected = new Set(selectedFolderPaths);

      if (isCurrentlySelected) {
        // Deselect this folder and any of its children
        for (const p of subtreePaths) {
          nextSelected.delete(p);
        }
      } else {
        // Select this folder and its children
        for (const p of subtreePaths) {
          nextSelected.add(p);
        }
      }

      useLibraryStore.getState().setSelectedFolderPaths(nextSelected, isCurrentlySelected ? undefined : node.path);
      lastClickedFolderRef.current = normNode;
      return;
    }

    // 3. Normal Click (no modifier key):
    // If this node (and its descendants) is ALREADY the only selection, toggle back to root/all
    const isOnlySelection = subtreePaths.length === selectedFolderPaths.size &&
      subtreePaths.every(p => selectedFolderPaths.has(p));

    if (isOnlySelection) {
      useLibraryStore.getState().setActiveFolderPath(rootPath || null);
      lastClickedFolderRef.current = null;
    } else {
      useLibraryStore.getState().setSelectedFolderPaths(new Set(subtreePaths), node.path);
      lastClickedFolderRef.current = normNode;
    }
  };

  const handleSelectAllInFolder = (node: TreeNode) => {
    const subtreePaths = collectAllFolderPaths(node);
    useLibraryStore.getState().selectAllInFolder(node.path, subtreePaths);
  };

  const handleSelectAllInMultiFolders = (topPaths: string[], allFolderPaths: string[]) => {
    useLibraryStore.getState().selectAllInFolders(topPaths, allFolderPaths);
  };

  const handleExpandAll = (targetNode: TreeNode) => {
    const updates: Record<string, boolean> = {};
    const traverse = (n: TreeNode) => {
      updates[n.path] = true;
      Object.values(n.children).forEach(traverse);
    };
    traverse(targetNode);
    setExpandedMap(prev => ({ ...prev, ...updates }));
  };

  const handleCollapseAll = (targetNode: TreeNode) => {
    const updates: Record<string, boolean> = {};
    const traverse = (n: TreeNode) => {
      updates[n.path] = false;
      Object.values(n.children).forEach(traverse);
    };
    traverse(targetNode);
    setExpandedMap(prev => ({ ...prev, ...updates }));
  };

  const handleExpandAllPaths = (paths: string[]) => {
    if (!tree) return;
    const pathSet = new Set(paths.map(p => normalizePath(p)));
    const updates: Record<string, boolean> = {};
    const traverse = (n: TreeNode, shouldExpandDescendants: boolean) => {
      const norm = normalizePath(n.path);
      const isTarget = pathSet.has(norm);
      const expandThis = isTarget || shouldExpandDescendants;
      if (expandThis) {
        updates[n.path] = true;
      }
      for (const child of Object.values(n.children)) {
        traverse(child, expandThis);
      }
    };
    traverse(tree, false);
    setExpandedMap(prev => ({ ...prev, ...updates }));
  };

  const handleCollapseAllPaths = (paths: string[]) => {
    const updates: Record<string, boolean> = {};
    for (const p of paths) {
      updates[p] = false;
    }
    setExpandedMap(prev => ({ ...prev, ...updates }));
  };

  const handleCreateSubfolder = async (parentPath: string, name: string) => {
    try {
      const createdPath = await invoke<string>('create_folder', { parentPath, name });
      useLibraryStore.getState().addDiscoveredFolders([createdPath]);
      setExtraFolders(prev => new Set([...prev, createdPath]));
      setExpandedMap(prev => ({ ...prev, [parentPath]: true }));
      useToastStore.getState().showSuccess(
        t('folderMenu.createFolderSuccess', { name, defaultValue: `Ordner „${name}“ wurde erstellt.` })
      );
      updateTreeNow();
    } catch (err: any) {
      console.error('Failed to create folder:', err);
      throw err;
    }
  };

  const handleRenameFolder = async (oldPath: string, newName: string) => {
    try {
      const newPath = await invoke<string>('rename_folder', { oldPath, newName });
      useLibraryStore.getState().renameFolderPath(oldPath, newPath);
      setExtraFolders(prev => {
        const next = new Set<string>();
        const normOld = normalizePath(oldPath);
        for (const p of prev) {
          if (normalizePath(p) === normOld) {
            next.add(newPath);
          } else {
            next.add(p);
          }
        }
        return next;
      });
      useToastStore.getState().showSuccess(
        t('folderMenu.renameFolderSuccess', { name: newName, defaultValue: `Ordner in „${newName}“ umbenannt.` })
      );
      updateTreeNow();
    } catch (err: any) {
      console.error('Failed to rename folder:', err);
      throw err;
    }
  };

  const handleDeleteRejectedInFolders = async (folderPaths: string[], isMulti: boolean) => {
    const allImages = useLibraryStore.getState().images;
    const folderSet = new Set(folderPaths.map(p => normalizeSlash(p)));

    const rejectedInFolders = allImages.filter(img => {
      const p = normalizeSlash(img.path);
      const lastSlash = p.lastIndexOf('/');
      const dir = lastSlash > 0 ? p.substring(0, lastSlash) : p;
      return folderSet.has(dir) && img.culling.flag === -1;
    });

    if (rejectedInFolders.length === 0) {
      useToastStore.getState().showInfo(t('folderMenu.noRejectedInFolder', 'Keine verworfenen Bilder in diesem Ordner vorhanden.'));
      return;
    }

    const count = rejectedInFolders.length;
    const checkPaths = [rootPath, ...folderPaths].filter(Boolean) as string[];
    const isNetwork = await invoke<boolean>('are_any_network_paths', { paths: checkPaths }).catch((err) => {
      console.error('Failed to check network path in purge rejected:', err);
      return false;
    });

    const confirmed = await useDialogStore.getState().confirmDestructive({
      title: isNetwork
        ? (isMulti
            ? t('folderDelete.multiNasTitle', { defaultValue: '⚠️ ACHTUNG: Dauerhaftes Löschen auf NAS / Netzwerk' })
            : t('delete.nasConfirmTitle', { defaultValue: '⚠️ ACHTUNG: Dauerhaftes Löschen auf NAS / Netzwerk' }))
        : t('delete.confirmTitle', { defaultValue: 'In den Papierkorb verschieben' }),
      message: isNetwork
        ? (isMulti
            ? t('folderDelete.multiNasMessage', {
                count,
                photoCount: count,
                defaultValue: `Die ${count} verworfenen Bilder in den ausgewählten Ordnern liegen auf einer Netzwerkfreigabe (NAS).\n\nDateien auf Netzwerklaufwerken können NICHT in den Papierkorb verschoben werden!\n\nSie werden DAUERHAFT und UNWIDERRUFLICH von der Festplatte gelöscht.\n\nMöchtest du diese ${count} Bilder jetzt wirklich unwiderruflich löschen?`
              })
            : t('delete.nasConfirmMessage', {
                count,
                defaultValue: `Die ${count} verworfenen Bilder liegen auf einer Netzwerkfreigabe (NAS).\n\nDateien auf Netzwerklaufwerken können NICHT in den Papierkorb verschoben werden!\n\nSie werden DAUERHAFT und UNWIDERRUFLICH von der Festplatte gelöscht.\n\nMöchtest du diese ${count} Bilder jetzt wirklich unwiderruflich löschen?`
              }))
        : t('delete.confirmMessage', {
            count,
            defaultValue: `Möchtest du ${count} verworfene(s) Bild(er) in den Papierkorb verschieben?`
          }),
      confirmLabel: isNetwork
        ? t('delete.nasOkLabel', { defaultValue: 'Unwiderruflich löschen' })
        : t('delete.okLabel', { defaultValue: 'In den Papierkorb' }),
      cancelLabel: t('delete.cancelLabel', { defaultValue: 'Abbrechen' })
    });

    if (confirmed) {
      try {
        const result = await invoke<{ deleted: string[]; failed: [string, string][] }>('delete_files', {
          paths: rejectedInFolders.map(i => i.path),
          toTrash: !isNetwork,
          archiveRoot: rootPath || null,
        });

        if (result.deleted.length > 0) {
          useLibraryStore.getState().removeImages(result.deleted);
          useCollectionsStore.getState().pruneDeletedPaths(result.deleted);
        }

        if (result.failed.length > 0) {
          const firstErr = result.failed[0][1];
          useToastStore.getState().showWarning(
            t('delete.partialFailed', {
              failed: result.failed.length,
              total: count,
              error: firstErr,
              defaultValue: `${result.failed.length} von ${count} Datei(en) konnten nicht gelöscht werden: ${firstErr}`
            })
          );
        } else {
          useToastStore.getState().showSuccess(
            isNetwork
              ? t('delete.nasSuccessToast', { count: result.deleted.length, defaultValue: `${result.deleted.length} Bild(er) dauerhaft vom Netzwerklaufwerk gelöscht.` })
              : t('delete.localSuccessToast', { count: result.deleted.length, defaultValue: `${result.deleted.length} Bild(er) in den Papierkorb verschoben.` })
          );
        }
      } catch (err: any) {
        useToastStore.getState().showError(t('delete.failedError', 'Löschen fehlgeschlagen: ') + (err?.message || err));
      }
    }
  };

  const handleDeleteFolders = async (paths: string[]) => {
    const curScanState = useLibraryStore.getState().scanState;
    if (curScanState === 'scanning' || curScanState === 'connecting' || curScanState === 'paused') {
      useToastStore.getState().showWarning(
        t('folderDelete.scanActiveWarning', { defaultValue: 'Während eines laufenden Archiv-Scans können keine Ordner gelöscht werden.' })
      );
      return;
    }

    if (!rootPath) {
      useToastStore.getState().showWarning(
        t('folderMenu.noRootPath', { defaultValue: 'Kein aktives Archiv ausgewählt.' })
      );
      return;
    }

    const validPaths = paths.filter(p => normalizePath(p) !== normalizePath(rootPath));
    if (validPaths.length === 0) {
      useToastStore.getState().showWarning(
        t('folderMenu.deleteRootProtected', 'Der Hauptordner kann nicht gelöscht werden')
      );
      return;
    }

    const checkPaths = [rootPath, ...validPaths].filter(Boolean) as string[];
    const isNas = await invoke<boolean>('are_any_network_paths', { paths: checkPaths }).catch((err) => {
      console.error('Failed to check network path in delete folders:', err);
      return false;
    });
    const allImages = useLibraryStore.getState().images;
    const normTargets = validPaths.map(p => normalizePath(p));
    const affectedImages = allImages.filter(img => {
      const normImg = normalizePath(img.path);
      return normTargets.some(t => normImg.startsWith(t + '/') || normImg === t);
    });
    const photoCount = affectedImages.length;

    if (validPaths.length === 1) {
      const folderPath = validPaths[0];
      const folderName = normalizeSlash(folderPath).split('/').pop() || folderPath;

      const confirmed = await useDialogStore.getState().confirmDestructive({
        title: isNas
          ? t('folderDelete.nasTitle', { defaultValue: '⚠️ ACHTUNG: Dauerhaftes Löschen auf NAS / Netzwerk' })
          : t('folderDelete.localTitle', { defaultValue: 'Ordner in den Papierkorb verschieben?' }),
        message: isNas
          ? t('folderDelete.nasMessage', {
              name: folderName,
              count: photoCount,
              defaultValue: `Der Ordner „${folderName}“ (${photoCount} Fotos) liegt auf einer Netzwerkfreigabe (NAS).\n\nDateien und Ordner auf Netzwerklaufwerken können NICHT in den Papierkorb verschoben werden!\n\nDer gesamte Ordner und alle darin enthaltenen Dateien und Unterordner werden DAUERHAFT und UNWIDERRUFLICH gelöscht.\n\nMöchtest du „${folderName}“ jetzt wirklich unwiderruflich löschen?`
            })
          : t('folderDelete.localMessage', {
              name: folderName,
              count: photoCount,
              defaultValue: `Möchtest du den Ordner „${folderName}“ (${photoCount} Fotos) und alle darin enthaltenen Dateien und Unterordner wirklich in den Papierkorb verschieben?`
            }),
        confirmLabel: isNas
          ? t('folderDelete.nasOk', { defaultValue: 'Unwiderruflich löschen' })
          : t('folderDelete.localOk', { defaultValue: 'In den Papierkorb' }),
        cancelLabel: t('folderDelete.cancel', { defaultValue: 'Abbrechen' })
      });

      if (confirmed) {
        try {
          await invoke('delete_folder', { path: folderPath, toTrash: !isNas, archiveRoot: rootPath });
          performPostFoldersDeleteCleanup([folderPath], isNas);
        } catch (err: any) {
          console.error('Failed to delete folder:', err);
          useToastStore.getState().showError(
            t('folderDelete.error', 'Löschen des Ordners fehlgeschlagen: ') + (err?.message || err)
          );
        }
      }
    } else {
      // Multi-Folder delete
      const count = validPaths.length;
      const confirmed = await useDialogStore.getState().confirmDestructive({
        title: isNas
          ? t('folderDelete.multiNasTitle', { defaultValue: '⚠️ ACHTUNG: Dauerhaftes Löschen auf NAS / Netzwerk' })
          : t('folderDelete.multiLocalTitle', { count, defaultValue: `${count} Ordner in den Papierkorb verschieben?` }),
        message: isNas
          ? t('folderDelete.multiNasMessage', {
              count,
              photoCount,
              defaultValue: `Die ${count} ausgewählten Ordner (mit insgesamt ${photoCount} Fotos) liegen ganz oder teilweise auf einer Netzwerkfreigabe (NAS).\n\nDateien und Ordner auf Netzwerklaufwerken können NICHT in den Papierkorb verschoben werden!\n\nAlle ausgewählten Ordner und alle darin enthaltenen Dateien und Unterordner werden DAUERHAFT und UNWIDERRUFLICH von der Festplatte gelöscht.\n\nMöchtest du diese ${count} Ordner jetzt wirklich unwiderruflich löschen?`
            })
          : t('folderDelete.multiLocalMessage', {
              count,
              photoCount,
              defaultValue: `Möchtest du die ${count} ausgewählten Ordner (mit insgesamt ${photoCount} Fotos) und alle darin enthaltenen Dateien und Unterordner wirklich in den Papierkorb verschieben?`
            }),
        confirmLabel: isNas
          ? t('folderDelete.nasOk', { defaultValue: 'Unwiderruflich löschen' })
          : t('folderDelete.localOk', { defaultValue: 'In den Papierkorb' }),
        cancelLabel: t('folderDelete.cancel', { defaultValue: 'Abbrechen' })
      });

      if (confirmed) {
        try {
          await invoke('delete_folders', { paths: validPaths, toTrash: !isNas, archiveRoot: rootPath });
          performPostFoldersDeleteCleanup(validPaths, isNas);
        } catch (err: any) {
          console.error('Failed to delete folders:', err);
          useToastStore.getState().showError(
            t('folderDelete.error', 'Löschen der Ordner fehlgeschlagen: ') + (err?.message || err)
          );
        }
      }
    }
  };

  const performPostFoldersDeleteCleanup = (folderPaths: string[], isNas: boolean) => {
    const normTargets = folderPaths.map(p => normalizePath(p));
    const isUnderAny = (p: string) => {
      const norm = normalizePath(p);
      return normTargets.some(t => norm.startsWith(t + '/') || norm === t);
    };

    const allImages = useLibraryStore.getState().images;
    const remaining = allImages.filter(img => !isUnderAny(img.path));
    useLibraryStore.getState().setImages(remaining);

    const curSelected = useLibraryStore.getState().selectedPaths;
    const nextSelected = new Set<string>();
    for (const p of curSelected) {
      if (!isUnderAny(p)) nextSelected.add(p);
    }
    useLibraryStore.getState().setSelectedPaths(nextSelected);

    setExtraFolders(prev => {
      const next = new Set<string>();
      for (const p of prev) {
        if (!isUnderAny(p)) next.add(p);
      }
      return next;
    });

    for (const fp of folderPaths) {
      useLibraryStore.getState().removeFolder(fp);
    }

    const curActive = normalizePath(useLibraryStore.getState().activeFolderPath || '');
    if (isUnderAny(curActive)) {
      useLibraryStore.getState().setActiveFolderPath(rootPath || null);
    }

    if (folderPaths.length === 1) {
      const folderName = normalizeSlash(folderPaths[0]).split('/').pop() || folderPaths[0];
      if (isNas) {
        useToastStore.getState().showSuccess(
          t('folderDelete.nasSuccess', { name: folderName, defaultValue: `Ordner „${folderName}“ dauerhaft vom Netzwerklaufwerk gelöscht.` })
        );
      } else {
        useToastStore.getState().showSuccess(
          t('folderDelete.localSuccess', { name: folderName, defaultValue: `Ordner „${folderName}“ in den Papierkorb verschoben.` })
        );
      }
    } else {
      const count = folderPaths.length;
      if (isNas) {
        useToastStore.getState().showSuccess(
          t('folderDelete.multiNasSuccess', { count, defaultValue: `${count} Ordner dauerhaft vom Netzwerklaufwerk gelöscht.` })
        );
      } else {
        useToastStore.getState().showSuccess(
          t('folderDelete.multiLocalSuccess', { count, defaultValue: `${count} Ordner in den Papierkorb verschoben.` })
        );
      }
    }

    updateTreeNow();
  };

  const handleStageFolders = async (topPaths: string[], allFolderPaths: string[]) => {
    if (!rootPath) return;
    const validPaths = topPaths.filter(p => normalizePath(p) !== normalizePath(rootPath));
    if (validPaths.length === 0) {
      useToastStore.getState().showWarning(
        t('folderMenu.deleteRootProtected', 'Der Hauptordner kann nicht gelöscht werden')
      );
      return;
    }
    stageFoldersForDeletion(validPaths);

    // Mark all photos in these folders as rejected (-1)
    const normTargets = (allFolderPaths.length > 0 ? allFolderPaths : validPaths).map(p => normalizePath(p));
    const isUnderAny = (p: string) => {
      const norm = normalizePath(p);
      return normTargets.some(t => norm.startsWith(t + '/') || norm === t);
    };
    const allImages = useLibraryStore.getState().images;
    const affectedImages = allImages.filter(img => isUnderAny(img.path));
    const affectedPaths = affectedImages.map(img => img.path);

    if (affectedPaths.length > 0) {
      useLibraryStore.getState().updateBatchCullingState(affectedPaths, { flag: -1 });
      invoke('set_culling_state_batch', {
        paths: affectedPaths,
        flag: -1,
        rating: null,
        color: null,
      }).catch((err) => {
        console.error('Failed to set culling state for staged folder images:', err);
      });
    }

    useToastStore.getState().showSuccess(
      t('folderDelete.stagedSuccess', { count: validPaths.length, defaultValue: `${validPaths.length} Ordner zum Löschen vorgemerkt (X)` })
    );
  };

  const handleUnstageFolders = async (topPaths: string[], allFolderPaths: string[]) => {
    unstageFoldersForDeletion(topPaths);

    // Unflag photos in these folders that were rejected (-1)
    const normTargets = (allFolderPaths.length > 0 ? allFolderPaths : topPaths).map(p => normalizePath(p));
    const isUnderAny = (p: string) => {
      const norm = normalizePath(p);
      return normTargets.some(t => norm.startsWith(t + '/') || norm === t);
    };
    const allImages = useLibraryStore.getState().images;
    const rejectedInFolders = allImages.filter(img => isUnderAny(img.path) && img.culling?.flag === -1);
    const affectedPaths = rejectedInFolders.map(img => img.path);

    if (affectedPaths.length > 0) {
      useLibraryStore.getState().updateBatchCullingState(affectedPaths, { flag: null });
      invoke('set_culling_state_batch', {
        paths: affectedPaths,
        flag: 0,
        rating: null,
        color: null,
      }).catch((err) => {
        console.error('Failed to clear culling state for unstaged folder images:', err);
      });
    }

    useToastStore.getState().showSuccess(
      t('folderDelete.unstagedSuccess', { count: topPaths.length, defaultValue: `Löschvormerkung für ${topPaths.length} Ordner aufgehoben` })
    );
  };

  const renderTree = () => {
    if (isLoading && imageCount === 0 && (!tree || Object.keys(tree.children).length === 0)) {
      return (
        <div className="flex flex-col items-center justify-center py-8 gap-2 text-txt-secondary">
          <Loader2 className="w-5 h-5 text-accent animate-spin" />
          <span className="text-xs">{t("sidebar.scanning", "Scanning library...")}</span>
        </div>
      );
    }
    if (!tree || Object.keys(tree.children).length === 0) {
      return <div className="text-xs text-txt-tertiary text-center py-4">{t("sidebar.noFolder")}</div>;
    }
    return Object.values(tree.children).sort((a,b) => a.name.localeCompare(b.name)).map((child) => (
      <TreeView 
        key={child.path} 
        node={child} 
        depth={0} 
        rootFolder={rootPath || ''} 
        expandedMap={expandedMap}
        selectedFolderPaths={selectedFolderPaths}
        ancestorFolderPaths={ancestorFolderPaths}
        onToggleExpand={handleToggleExpand}
        onContextMenu={handleContextMenu}
        onFolderClick={handleFolderClick}
      />
    ));
  };

  return (
    <div className="w-full h-full bg-app-panel flex flex-col min-h-0 overflow-hidden">
      {/* Section 1: Collections */}
      <div data-tour="library-collections" className="flex flex-col flex-shrink-0">
        <div 
          className="px-4 py-3 border-b border-app-border flex items-center justify-between cursor-pointer hover:bg-app-hover/50 transition-colors select-none" 
          onClick={() => setCollectionsOpen(!collectionsOpen)}
        >
          <div className="flex items-center gap-2">
            <ChevronDown className={`w-3.5 h-3.5 text-txt-tertiary transition-transform duration-150 ${!collectionsOpen ? "-rotate-90" : ""}`} />
            <h2 className="text-xs font-semibold text-txt-secondary uppercase tracking-wider flex items-center gap-2">
              <Bookmark className="w-3.5 h-3.5" />
              {t("sidebar.collections")}
            </h2>
          </div>
          <button
            data-tour="collection-export"
            onClick={(e) => {
              e.stopPropagation();
              if (!collectionsOpen) setCollectionsOpen(true);
              collectionsTreeRef.current?.openCreateAlbum();
            }}
            className="p-1 text-txt-tertiary hover:text-txt-primary hover:bg-hi-10 rounded transition-colors cursor-pointer"
            title={t("collections.newCollection", "Neue Sammlung")}
          >
            <Plus className="w-3.5 h-3.5" />
          </button>
        </div>
        <div className={`p-2 space-y-1.5 border-b border-app-border max-h-72 overflow-y-auto ${!collectionsOpen ? "hidden" : ""}`}>
          {lastImportPaths.length > 0 && (
            <button 
              onClick={() => {
                if (isViewingLastImport && !activeCollectionId) {
                  // Deselect last import, switch back to full tree
                  setIsViewingLastImport(false);
                  useLibraryStore.getState().setActiveFolderPath(rootPath || null);
                } else {
                  selectCollection(null);
                  setIsViewingLastImport(true);
                }
              }}
              onContextMenu={(e) => {
                e.preventDefault();
                e.stopPropagation();
                setLastImportMenu({ x: e.clientX, y: e.clientY });
              }}
              className={`w-full flex items-center justify-between px-2.5 py-1.5 rounded-lg text-xs transition-colors cursor-pointer ${isViewingLastImport && !activeCollectionId ? 'bg-accent/20 text-accent font-semibold' : 'text-txt-primary hover:bg-app-hover'}`}
            >
              <div className="flex items-center gap-2 truncate">
                <Sparkles className="w-3.5 h-3.5 text-accent flex-shrink-0" />
                <span className="truncate">{t("sidebar.lastImport")}</span>
              </div>
              <span className="text-[10px] text-txt-tertiary flex-shrink-0">({lastImportPaths.length})</span>
            </button>
          )}
          <CollectionsTree
            ref={collectionsTreeRef}
            activeCollectionId={activeCollectionId}
            onSelectCollection={(id, name) => {
              setIsViewingLastImport(false);
              selectCollection(id, name);
              if (!id) {
                useLibraryStore.getState().setActiveFolderPath(rootPath || null);
                useLibraryStore.getState().setSelectedFolderPaths(new Set());
              } else {
                useLibraryStore.getState().setSelectedFolderPaths(new Set());
                useLibraryStore.getState().setActiveFolderPath(null);
              }
            }}
          />
        </div>
      </div>

      {/* Section 2: Library */}
      <div data-tour="library-folder-tree" className="flex flex-col flex-1 min-h-0">
        <div 
          className="relative px-4 py-3 border-b border-app-border flex items-center justify-between cursor-pointer hover:bg-app-hover/50 transition-colors flex-shrink-0 select-none" 
          onClick={() => setLibraryOpen(!libraryOpen)}
        >
          <div className="flex items-center gap-2">
            <ChevronDown className={`w-3.5 h-3.5 text-txt-tertiary transition-transform duration-150 ${!libraryOpen ? "-rotate-90" : ""}`} />
            <h2 className="text-xs font-semibold text-txt-secondary uppercase tracking-wider flex items-center gap-2">
              <HardDrive className="w-3.5 h-3.5" />
              {t("sidebar.library")}
              {isLoading && <Loader2 className="w-3 h-3 text-accent animate-spin ml-1" />}
            </h2>
          </div>
          <div 
            className="flex items-center bg-hi-5 hover:bg-hi-10 rounded border border-hi-10 transition-colors"
            onClick={(e) => e.stopPropagation()}
            onContextMenu={(e) => {
              e.preventDefault();
              e.stopPropagation();
              setScanMenuOpen(true);
            }}
          >
            <button
              onClick={(e) => {
                e.stopPropagation();
                useLibraryStore.getState().reconcileActiveFolder();
              }}
              className="p-1 text-txt-tertiary hover:text-txt-primary transition-colors cursor-pointer"
              title={t("scanMenu.refreshFolder", "Aktuellen Ordner aktualisieren (F5)")}
            >
              <RefreshCw className="w-3.5 h-3.5" />
            </button>
            <div className="w-[1px] h-3 bg-hi-10" />
            <button
              onClick={(e) => {
                e.stopPropagation();
                setScanMenuOpen((prev) => !prev);
              }}
              className="px-0.5 py-1 text-txt-tertiary hover:text-txt-primary transition-colors cursor-pointer"
              title={t("scanMenu.options", "Scan-Optionen")}
            >
              <ChevronDown className={`w-3 h-3 transition-transform ${scanMenuOpen ? "rotate-180" : ""}`} />
            </button>
          </div>

          {scanMenuOpen && (
            <>
              <div className="fixed inset-0 z-50 cursor-default" onClick={(e) => { e.stopPropagation(); setScanMenuOpen(false); }} />
              <div 
                className="absolute right-3 top-full mt-1 w-72 max-w-[calc(100%-1.5rem)] bg-app-menu/95 backdrop-blur-md border border-hi-15 rounded-xl shadow-2xl z-50 overflow-hidden text-xs py-1 animate-in fade-in zoom-in-95 duration-100 select-none text-txt-primary"
                onClick={(e) => e.stopPropagation()}
              >
                {/* Typ A */}
                <button
                  className="w-full text-left px-3 py-2 hover:bg-hi-10 text-txt-secondary hover:text-txt-primary transition-colors flex items-center justify-between group cursor-pointer"
                  onClick={() => {
                    setScanMenuOpen(false);
                    useLibraryStore.getState().reconcileActiveFolder();
                  }}
                >
                  <span className="flex items-center gap-2 min-w-0">
                    <RefreshCw className="w-3.5 h-3.5 text-txt-tertiary group-hover:text-accent flex-shrink-0" />
                    <span className="truncate">{t("scanMenu.refreshFolder", "Aktuellen Ordner aktualisieren")}</span>
                  </span>
                  <kbd className="text-[10px] font-mono text-txt-tertiary bg-hi-5 border border-hi-10 px-1 rounded ml-2 flex-shrink-0">F5</kbd>
                </button>

                {/* Typ B */}
                <button
                  className="w-full text-left px-3 py-2 hover:bg-hi-10 text-txt-secondary hover:text-txt-primary transition-colors flex items-center justify-between group cursor-pointer"
                  onClick={() => {
                    setScanMenuOpen(false);
                    useLibraryStore.getState().reconcileArchiveDelta();
                  }}
                >
                  <span className="flex items-center gap-2 min-w-0">
                    <Zap className="w-3.5 h-3.5 text-accent flex-shrink-0" />
                    <span className="truncate">{t("scanMenu.syncArchive", "Gesamtes Archiv synchronisieren")}</span>
                  </span>
                  <kbd className="text-[10px] font-mono text-txt-tertiary bg-hi-5 border border-hi-10 px-1 rounded ml-2 flex-shrink-0">Shift+F5</kbd>
                </button>

                <div className="h-[1px] bg-hi-10 my-1" />

                {/* Typ C */}
                <button
                  className="w-full text-left px-3 py-2 hover:bg-danger/15 text-txt-secondary hover:text-danger transition-colors flex items-start gap-2 group cursor-pointer"
                  onClick={() => {
                    setScanMenuOpen(false);
                    setShowRebuildConfirm(true);
                  }}
                >
                  <AlertTriangle className="w-3.5 h-3.5 text-danger flex-shrink-0 mt-0.5" />
                  <span className="leading-snug break-words">{t("scanMenu.rebuildCatalog", "Archiv-Index & Cache vollständig neu aufbauen...")}</span>
                </button>
              </div>
            </>
          )}
        </div>
        
        <div className={`flex flex-col flex-1 min-h-0 ${!libraryOpen ? "hidden" : ""}`}>
          {/* Active Folder Display */}
          <div className="p-3 border-b border-app-border/50 flex flex-col gap-2 flex-shrink-0 relative">
            <button 
              onClick={() => setDropdownOpen(!dropdownOpen)} 
              onContextMenu={(e) => {
                if (tree) {
                  e.preventDefault();
                  e.stopPropagation();
                  handleContextMenu(e, tree);
                }
              }}
              className="w-full flex items-center justify-between px-3 py-1.5 bg-app-card hover:bg-app-hover border border-app-border rounded-lg transition-colors text-xs text-txt-primary group"
            >
              <div className="flex items-center gap-2 min-w-0 flex-1 mr-1.5">
                <HardDrive className="w-3.5 h-3.5 text-accent flex-shrink-0" />
                <span className="truncate font-medium text-left" title={rootPath || undefined}>
                  {rootPath ? (locations.find(l => normalizePath(l.path) === normalizePath(rootPath))?.name || normalizeSlash(rootPath).split('/').pop()) : t("sidebar.noFolder")}
                </span>
              </div>
              <div className="flex items-center gap-1.5 flex-shrink-0">
                {rootPath && isArchiveOffline && (
                  <span
                    className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-warning/15 border border-warning/30 text-warning-fg text-[10px] font-semibold leading-none flex-shrink-0"
                    title={t('sidebar.offlineBadgeTooltip')}
                  >
                    <span className="w-1.5 h-1.5 rounded-full bg-warning" />
                    {t('sidebar.offlineBadge')}
                  </span>
                )}
                {rootPath && (
                  <span
                    className="flex items-center"
                    title={
                      isFullyIndexed 
                        ? t('sidebar.fullyCachedTooltip', 'Archiv ist vollständig im lokalen High-Speed-Cache (100% Offline-Ready, 60 FPS)')
                        : scanState === 'scanning'
                          ? t('sidebar.cachingInProgressTooltip', 'Archiv-Cache wird im Hintergrund aufgebaut...')
                          : t('sidebar.notFullyCachedTooltip', 'Archiv ist noch nicht vollständig gecacht (Vorschauen werden bei Bedarf geladen)')
                    }
                  >
                    <Zap 
                      className={`w-3.5 h-3.5 transition-colors ${
                        isFullyIndexed 
                          ? 'text-accent fill-accent/20' 
                          : scanState === 'scanning' 
                            ? 'text-accent animate-pulse' 
                            : 'text-white/20'
                      }`} 
                    />
                  </span>
                )}
                <ChevronDown className="w-3.5 h-3.5 text-txt-tertiary flex-shrink-0" />
              </div>
            </button>

            {dropdownOpen && (
              <>
                <div className="fixed inset-0 z-40" onClick={() => setDropdownOpen(false)}></div>
                <div className="absolute top-[3.2rem] left-3 right-3 bg-app-card border border-app-border rounded-lg shadow-xl z-50 overflow-hidden text-xs py-1 animate-in fade-in zoom-in-95 duration-100">
                  
                  {rootPath && !isCurrentRootInLocations && (
                    <>
                      <button
                        onClick={() => {
                          setDropdownOpen(false);
                          const defaultName = normalizeSlash(rootPath).split('/').pop() || rootPath;
                          addLocation({ id: Date.now().toString(), name: defaultName, path: rootPath });
                          useToastStore.getState().showSuccess(
                            t("sidebar.savedAsLocationToast", { name: defaultName }),
                            t("sidebar.locationsTitle")
                          );
                        }}
                        className="w-full text-left px-3 py-2 bg-accent/10 hover:bg-accent/20 text-accent font-medium transition-colors flex items-center gap-2"
                        title={rootPath}
                      >
                        <Bookmark className="w-3.5 h-3.5 flex-shrink-0" />
                        <span className="truncate">{t("sidebar.saveAsLocation")}</span>
                      </button>
                      <div className="h-px bg-app-border my-1"></div>
                    </>
                  )}

                  {locations.length > 0 && (
                    <>
                      <div className="px-3 py-1.5 text-[10px] font-bold text-txt-tertiary uppercase tracking-wider">{t("sidebar.locationsTitle")}</div>
                      {locations.map(loc => (
                        <button 
                          key={loc.id}
                          className="w-full text-left px-3 py-2 hover:bg-app-hover text-txt-secondary hover:text-txt-primary truncate transition-colors flex items-center gap-2"
                          onClick={() => {
                            setDropdownOpen(false);
                            handleFolderChange(loc.path);
                          }}
                        >
                          <Folder className="w-3.5 h-3.5 text-accent flex-shrink-0" />
                          <span className="truncate">{loc.name}</span>
                        </button>
                      ))}
                      <div className="h-px bg-app-border my-1"></div>
                    </>
                  )}

                  {tempRecentPaths.length > 0 && (
                    <>
                      <div className="px-3 py-1.5 text-[10px] font-bold text-txt-tertiary uppercase tracking-wider">
                        {t("sidebar.recentFoldersTitle")}
                      </div>
                      {tempRecentPaths.map((recentPath) => {
                        const folderName = normalizeSlash(recentPath).split('/').pop() || recentPath;
                        return (
                          <button
                            key={recentPath}
                            title={recentPath}
                            className="w-full text-left px-3 py-1.5 hover:bg-app-hover text-txt-secondary hover:text-txt-primary truncate transition-colors flex items-center gap-2"
                            onClick={() => {
                              setDropdownOpen(false);
                              addRecentPath(recentPath);
                              handleFolderChange(recentPath);
                            }}
                          >
                            <Clock className="w-3.5 h-3.5 text-txt-tertiary flex-shrink-0" />
                            <span className="truncate">{folderName}</span>
                          </button>
                        );
                      })}
                      <div className="h-px bg-app-border my-1"></div>
                    </>
                  )}
                  
                  <button 
                    onClick={async () => {
                      setDropdownOpen(false);
                      const selected = await open({ directory: true });
                      if (selected && typeof selected === 'string') {
                        const defaultName = normalizeSlash(selected).split('/').pop() || selected;
                        addLocation({ id: Date.now().toString(), name: defaultName, path: selected });
                        handleFolderChange(selected);
                      }
                    }}
                    className="w-full text-left px-3 py-2 hover:bg-app-hover text-txt-secondary hover:text-accent transition-colors flex items-center gap-2"
                  >
                    <Plus className="w-3.5 h-3.5 flex-shrink-0" />
                    <span className="truncate">{t("sidebar.addLocation")}</span>
                  </button>

                  <button 
                    onClick={async () => {
                      setDropdownOpen(false);
                      const selected = await open({ directory: true });
                      if (selected && typeof selected === 'string') {
                        addRecentPath(selected);
                        handleFolderChange(selected);
                      }
                    }}
                    className="w-full text-left px-3 py-2 hover:bg-app-hover text-txt-secondary hover:text-txt-primary transition-colors flex items-center gap-2"
                  >
                    <FolderOpen className="w-3.5 h-3.5 flex-shrink-0" />
                    <span className="truncate">{t("sidebar.browseTemp")}</span>
                  </button>

                </div>
              </>
            )}
          </div>

          {/* Entire Archive (Sticky Root) */}
          {rootPath && (
            <div className="px-2 pt-2 pb-1 border-b border-app-border/40 flex-shrink-0">
              <button
                onClick={handleSelectEntireArchive}
                onContextMenu={(e) => {
                  if (tree) {
                    e.preventDefault();
                    e.stopPropagation();
                    handleContextMenu(e, tree);
                  }
                }}
                className={`w-full flex items-center justify-between px-2.5 py-1.5 rounded-lg text-xs transition-colors cursor-pointer select-none ${
                  isEntireArchiveActive 
                    ? 'bg-accent/20 text-accent font-semibold' 
                    : 'text-txt-primary hover:bg-app-hover'
                }`}
                title={t('sidebar.entireArchiveTooltip', 'Gesamtes Archiv anzeigen (Esc)')}
              >
                <div className="flex items-center gap-2 truncate">
                  <Images className={`w-3.5 h-3.5 flex-shrink-0 ${isEntireArchiveActive ? 'text-accent' : 'text-txt-secondary'}`} />
                  <span className="truncate">{t('sidebar.entireArchive', 'Gesamtes Archiv')}</span>
                </div>
                <span className="text-[10px] text-txt-tertiary font-mono flex-shrink-0">
                  ({imageCount})
                </span>
              </button>
            </div>
          )}

          {/* Tree Scroll Area */}
          <div className="flex-1 overflow-y-auto p-2">
            {renderTree()}
          </div>
        </div>
      </div>

      {/* Collapsible Browse By (Metadata Facets) Section */}
      <BrowseBySection />

      {/* Folder Context Menu */}
      {contextMenu && (
        <FolderContextMenu
          x={contextMenu.x}
          y={contextMenu.y}
          isMultiSelect={contextMenu.isMultiSelect}
          folderCount={contextMenu.folderCount}
          nodePath={contextMenu.node.path}
          nodeName={contextMenu.node.name}
          isRoot={!rootPath || contextMenu.topSelectedPaths.some(p => normalizePath(p) === normalizePath(rootPath))}
          hasChildren={contextMenu.hasChildren}
          fileCount={contextMenu.totalPhotoCount}
          hasRejectedPhotos={contextMenu.rejectedPhotoCount > 0}
          rejectedCount={contextMenu.rejectedPhotoCount}
          isStagedForDeletion={stagedDeleteFolderPaths.has(normalizeSlash(contextMenu.node.path))}
          onClose={() => setContextMenu(null)}
          onShowInFinder={() => handleShowInFinder([contextMenu.node.path])}
          onRefreshFolder={() => useLibraryStore.getState().reconcileFolder(contextMenu.node.path)}
          onSelectAllInFolder={() => {
            if (contextMenu.isMultiSelect) {
              handleSelectAllInMultiFolders(contextMenu.topSelectedPaths, contextMenu.allSelectedFolderPaths);
            } else {
              handleSelectAllInFolder(contextMenu.node);
            }
          }}
          onExpandAll={() => {
            if (contextMenu.isMultiSelect) {
              handleExpandAllPaths(contextMenu.topSelectedPaths);
            } else {
              handleExpandAll(contextMenu.node);
            }
          }}
          onCollapseAll={() => {
            if (contextMenu.isMultiSelect) {
              handleCollapseAllPaths(contextMenu.topSelectedPaths);
            } else {
              handleCollapseAll(contextMenu.node);
            }
          }}
          onNewSubfolder={() => {
            const path = contextMenu.node.path;
            const name = contextMenu.node.name;
            setContextMenu(null);
            setNewFolderModal({ parentPath: path, parentName: name });
          }}
          onRenameFolder={() => {
            const path = contextMenu.node.path;
            const name = contextMenu.node.name;
            setContextMenu(null);
            setRenameFolderModal({ path, name });
          }}
          onDeleteRejectedInFolder={() => {
            const paths = contextMenu.allSelectedFolderPaths;
            const isMulti = contextMenu.isMultiSelect;
            setContextMenu(null);
            handleDeleteRejectedInFolders(paths, isMulti);
          }}
          onDeleteFolder={() => {
            const paths = contextMenu.topSelectedPaths;
            setContextMenu(null);
            handleDeleteFolders(paths);
          }}
          onStageFolder={() => {
            const paths = contextMenu.topSelectedPaths.length > 0 ? contextMenu.topSelectedPaths : [contextMenu.node.path];
            setContextMenu(null);
            handleStageFolders(paths, contextMenu.allSelectedFolderPaths);
          }}
          onUnstageFolder={() => {
            const paths = contextMenu.topSelectedPaths.length > 0 ? contextMenu.topSelectedPaths : [contextMenu.node.path];
            setContextMenu(null);
            handleUnstageFolders(paths, contextMenu.allSelectedFolderPaths);
          }}
        />
      )}

      {/* New Subfolder Modal */}
      {newFolderModal && (
        <NewFolderModal
          isOpen={true}
          parentPath={newFolderModal.parentPath}
          parentName={newFolderModal.parentName}
          onClose={() => setNewFolderModal(null)}
          onCreate={(name) => handleCreateSubfolder(newFolderModal.parentPath, name)}
        />
      )}

      {/* Rename Folder Modal */}
      {renameFolderModal && (
        <RenameFolderModal
          isOpen={true}
          folderPath={renameFolderModal.path}
          currentName={renameFolderModal.name}
          onClose={() => setRenameFolderModal(null)}
          onRename={(newName) => handleRenameFolder(renameFolderModal.path, newName)}
        />
      )}

      {/* Last Import Context Menu */}
      {lastImportMenu && (
        <LastImportContextMenu
          x={lastImportMenu.x}
          y={lastImportMenu.y}
          itemCount={lastImportPaths.length}
          onClose={() => setLastImportMenu(null)}
          onAddToCollection={handleAddToCollectionFromLastImport}
          onCreateCollectionAndAdd={handleCreateCollectionAndAddFromLastImport}
        />
      )}

      {/* Temporary Location Collections Protection Modal */}
      {tempLocationDialog && (
        <TempLocationCollectionsModal
          isOpen={tempLocationDialog.isOpen}
          folderName={tempLocationDialog.folderName}
          collectionsCount={tempLocationDialog.collectionsCount}
          onSaveAsLocation={handleSaveTempAsLocation}
          onDiscardCollections={handleDiscardTempCollections}
          onCancel={handleCancelTempDialog}
        />
      )}

      {/* Rebuild Catalog Confirmation Modal (Typ C) */}
      {showRebuildConfirm && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm animate-in fade-in duration-150">
          <div 
            className="bg-app-menu border border-hi-15 rounded-2xl p-5 max-w-md w-full shadow-2xl flex flex-col gap-4 text-left select-none animate-in zoom-in-95 duration-150"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start gap-3.5">
              <div className="p-2.5 rounded-xl bg-danger/15 text-danger border border-danger/25 flex-shrink-0">
                <AlertTriangle className="w-5 h-5" />
              </div>
              <div className="flex-1 min-w-0">
                <h3 className="text-sm font-semibold text-white">
                  {t("scanMenu.rebuildConfirmTitle", "Archiv-Index & Cache neu aufbauen")}
                </h3>
                <p className="text-xs text-txt-secondary mt-1.5 leading-relaxed">
                  {t("scanMenu.rebuildConfirmMessage", {
                    count: imageCount.toLocaleString(),
                    defaultValue: `Möchtest du alle ${imageCount.toLocaleString()} Fotos auf diesem Speicherort wirklich vollständig neu einlesen? Dieser Vorgang kann auf langsamen Medien längere Zeit in Anspruch nehmen.`
                  })}
                </p>
              </div>
            </div>

            <div className="flex items-center justify-end gap-2.5 pt-2 border-t border-hi-10">
              <button
                type="button"
                onClick={() => setShowRebuildConfirm(false)}
                className="px-3.5 py-1.5 text-xs font-medium text-txt-secondary hover:text-txt-primary bg-hi-5 hover:bg-hi-10 rounded-lg transition-colors cursor-pointer"
              >
                {t("scanMenu.cancel", "Abbrechen")}
              </button>
              <button
                type="button"
                onClick={() => {
                  setShowRebuildConfirm(false);
                  useLibraryStore.getState().rebuildArchiveCatalog();
                }}
                className="px-3.5 py-1.5 text-xs font-semibold text-white bg-danger hover:bg-danger/90 rounded-lg shadow-sm transition-colors cursor-pointer"
              >
                {t("scanMenu.rebuildConfirmBtn", "Neu aufbauen")}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
