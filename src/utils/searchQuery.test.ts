import type { LibraryImage } from '../stores/libraryStore';
import {
  parseSearchQuery,
  matchesSearchQuery,
  upsertQueryToken,
  isQueryTokenActive,
} from './searchQuery.ts';

function assertEqual<T>(actual: T, expected: T, label: string) {
  if (actual !== expected) {
    throw new Error(`${label}: expected ${JSON.stringify(expected)}, got ${JSON.stringify(actual)}`);
  }
}

function makeImg(overrides: Partial<LibraryImage> = {}): LibraryImage {
  return {
    path: '/archive/2023/2023-08-15/DSC00001.ARW',
    name: 'DSC00001.ARW',
    size: 42_000_000,
    date: '2023-08-15T14:22:10',
    camera: 'Sony ILCE-6700',
    lens: 'FE 24mm F1.4 GM',
    iso: 'ISO 1600',
    aperture: 'f/1.4',
    shutter: '1/1000s',
    is_raw: true,
    is_video: false,
    culling: {
      flag: 1,
      rating: 4,
      color: 'green',
      tags: ['Tara', 'Sunset'],
    },
    ...overrides,
  };
}

// 1. Multi-token free text with logical AND across fields
{
  const img = makeImg();
  assertEqual(matchesSearchQuery(img, parseSearchQuery('sony 24mm')), true, 'freeText sony 24mm');
  assertEqual(matchesSearchQuery(img, parseSearchQuery('dsc00001 tara')), true, 'freeText dsc00001 tara');
  assertEqual(matchesSearchQuery(img, parseSearchQuery('sony nikon')), false, 'freeText sony nikon');
  assertEqual(matchesSearchQuery(img, parseSearchQuery('')), true, 'freeText empty');
}

// 2. Quoted values for camera: and lens:
{
  const img = makeImg();
  assertEqual(matchesSearchQuery(img, parseSearchQuery('camera:"Sony ILCE-6700"')), true, 'camera quoted');
  assertEqual(matchesSearchQuery(img, parseSearchQuery('cam:"Sony ILCE-6700"')), true, 'cam alias quoted');
  assertEqual(matchesSearchQuery(img, parseSearchQuery('camera:"Nikon Z 8"')), false, 'camera mismatch');
  assertEqual(matchesSearchQuery(img, parseSearchQuery('lens:"24mm F1.4"')), true, 'lens quoted');
}

// 3. Exact, comparison, and range filters for iso:
{
  const img1600 = makeImg({ iso: 'ISO 1600' });
  const img100 = makeImg({ iso: '100' });
  const imgNoIso = makeImg({ iso: null });

  assertEqual(matchesSearchQuery(img1600, parseSearchQuery('iso:1600')), true, 'iso exact');
  assertEqual(matchesSearchQuery(img1600, parseSearchQuery('iso:>=1600')), true, 'iso >=');
  assertEqual(matchesSearchQuery(img1600, parseSearchQuery('iso:>1600')), false, 'iso >');
  assertEqual(matchesSearchQuery(img1600, parseSearchQuery('iso:800-3200')), true, 'iso range hit');
  assertEqual(matchesSearchQuery(img100, parseSearchQuery('iso:800-3200')), false, 'iso range miss');
  assertEqual(matchesSearchQuery(img100, parseSearchQuery('iso:<=400')), true, 'iso <=');
  assertEqual(matchesSearchQuery(imgNoIso, parseSearchQuery('iso:>=100')), false, 'iso null');
}

// 4. type: raw, jpg, video, and concrete extensions including stacks
{
  const rawImg = makeImg({ name: 'L1000123.DNG', is_raw: true, is_video: false });
  const jpgImg = makeImg({ name: 'IMG_0001.JPG', is_raw: false, is_video: false });
  const vidImg = makeImg({ name: 'CLIP001.MP4', is_raw: false, is_video: true });
  const stacked = makeImg({
    name: 'DSC00001.ARW',
    is_raw: true,
    stackMembers: [makeImg({ name: 'DSC00001.ARW', is_raw: true }), jpgImg],
  });

  assertEqual(matchesSearchQuery(rawImg, parseSearchQuery('type:raw')), true, 'type raw');
  assertEqual(matchesSearchQuery(rawImg, parseSearchQuery('type:dng')), true, 'type dng');
  assertEqual(matchesSearchQuery(rawImg, parseSearchQuery('type:arw')), false, 'type arw miss');
  assertEqual(matchesSearchQuery(jpgImg, parseSearchQuery('type:jpg')), true, 'type jpg');
  assertEqual(matchesSearchQuery(jpgImg, parseSearchQuery('type:jpeg')), true, 'type jpeg');
  assertEqual(matchesSearchQuery(vidImg, parseSearchQuery('type:video')), true, 'type video');
  assertEqual(matchesSearchQuery(vidImg, parseSearchQuery('type:mp4')), true, 'type mp4');
  assertEqual(matchesSearchQuery(stacked, parseSearchQuery('type:jpg')), true, 'type stacked jpg');
}

// 5. rating:, tag:, and date: prefixes
{
  const img = makeImg();
  assertEqual(matchesSearchQuery(img, parseSearchQuery('rating:>=4')), true, 'rating >=4');
  assertEqual(matchesSearchQuery(img, parseSearchQuery('rating:5')), false, 'rating 5 miss');
  assertEqual(
    matchesSearchQuery(makeImg({ culling: { flag: null, rating: 0, color: null, tags: [] } }), parseSearchQuery('rating:0')),
    true,
    'rating 0'
  );
  assertEqual(matchesSearchQuery(img, parseSearchQuery('tag:tara')), true, 'tag tara');
  assertEqual(matchesSearchQuery(img, parseSearchQuery('kw:sunset')), true, 'kw sunset');
  assertEqual(matchesSearchQuery(img, parseSearchQuery('tag:missing')), false, 'tag miss');
  assertEqual(matchesSearchQuery(img, parseSearchQuery('date:2023-08')), true, 'date 2023-08');
  assertEqual(matchesSearchQuery(img, parseSearchQuery('taken:2024')), false, 'taken 2024 miss');
}

// 6. upsertQueryToken: set, replace, and toggle
{
  const q1 = upsertQueryToken('', 'camera', 'Sony ILCE-6700');
  assertEqual(q1, 'camera:"Sony ILCE-6700"', 'upsert insert quoted');
  assertEqual(isQueryTokenActive(q1, 'camera', 'Sony ILCE-6700'), true, 'active check');

  const q2 = upsertQueryToken('camera:"Sony ILCE-6700" sunset', 'camera', 'Nikon Z 8');
  assertEqual(q2, 'camera:"Nikon Z 8" sunset', 'upsert replace');

  const q3 = upsertQueryToken(q2, 'camera', 'Nikon Z 8');
  assertEqual(q3, 'sunset', 'upsert toggle off');

  const t1 = upsertQueryToken('tag:Tara', 'tag', 'Sunset');
  assertEqual(t1, 'tag:Tara tag:Sunset', 'upsert multi-tag append');
  const t2 = upsertQueryToken(t1, 'tag', 'tara');
  assertEqual(t2, 'tag:Sunset', 'upsert multi-tag toggle');
}

// 7. Archive root prefix is ignored in free-text path matching
{
  const parsed = parseSearchQuery('ole');
  const rootPrefix = '/users/ole/photos/';
  const outsideSubfolder = makeImg({ path: '/Users/ole/Photos/2024/DSC0001.ARW', name: 'DSC0001.ARW' });
  const insideSubfolder = makeImg({ path: '/Users/ole/Photos/2024/Ole-Trip/DSC0001.ARW', name: 'DSC0001.ARW' });
  assertEqual(matchesSearchQuery(outsideSubfolder, parsed, rootPrefix), false, 'ignore archive root prefix');
  assertEqual(matchesSearchQuery(insideSubfolder, parsed, rootPrefix), true, 'match subfolder inside archive');
}

// 8. Stack-member fallback for camera:, lens:, iso:, and date:
{
  const rawOnly = makeImg({ camera: null, lens: null, iso: null, date: null, date_modified: null });
  const companionJpg = makeImg({
    name: 'DSC00001.JPG',
    is_raw: false,
    camera: 'Sony ILCE-6700',
    lens: 'FE 24mm F1.4 GM',
    iso: 'ISO 3200',
    date: '2025-09-12T10:00:00',
  });
  const stacked = makeImg({
    camera: null,
    lens: null,
    iso: null,
    date: null,
    date_modified: null,
    stackMembers: [rawOnly, companionJpg],
  });
  assertEqual(matchesSearchQuery(stacked, parseSearchQuery('camera:sony')), true, 'stack fallback camera:');
  assertEqual(matchesSearchQuery(stacked, parseSearchQuery('lens:24mm')), true, 'stack fallback lens:');
  assertEqual(matchesSearchQuery(stacked, parseSearchQuery('iso:>=1600')), true, 'stack fallback iso:');
  assertEqual(matchesSearchQuery(stacked, parseSearchQuery('date:2025-09')), true, 'stack fallback date:');
}

console.log('All searchQuery assertions passed.');
