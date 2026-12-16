import test from 'node:test'
import assert from 'node:assert/strict'
import { catalogMatches } from '../src/catalog-search.js'
test('catalog search matches by item name and ingredients, folds kana and latin width',()=>{
  assert.equal(catalogMatches('ｶﾞﾗｽ  すな',['青いガラス','砂','すな']),true)
  assert.equal(catalogMatches('abc 、イタ',['ＡＢＣ','板','いた']),true)
  assert.equal(catalogMatches('がらす 石',['ガラス','砂']),false)
  assert.equal(catalogMatches('',['木の板']),true)
})
