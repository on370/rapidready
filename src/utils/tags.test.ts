import { parseCommaTags } from './tags.ts';

function assertDeepEqual(actual: string[], expected: string[], msg?: string) {
  if (JSON.stringify(actual) !== JSON.stringify(expected)) {
    throw new Error(msg || `Expected ${JSON.stringify(expected)}, got ${JSON.stringify(actual)}`);
  }
}

console.log('Testing parseCommaTags...');

assertDeepEqual(parseCommaTags(''), []);
assertDeepEqual(parseCommaTags(' , ,  '), []);
assertDeepEqual(parseCommaTags('a, , b,'), ['a', 'b']);
assertDeepEqual(parseCommaTags('  Sonne , sonne, Strand , STRAND , Meer '), [
  'Sonne',
  'Strand',
  'Meer',
]);

console.log('All parseCommaTags tests passed.');
