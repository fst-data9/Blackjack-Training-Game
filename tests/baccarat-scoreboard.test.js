import test from 'node:test';
import assert from 'node:assert/strict';
import { buildBigRoad, buildBeadPlate } from '../baccarat-scoreboard.js';
const results = sequence => [...sequence].map(w => ({ winner: { B: 'banker', P: 'player', T: 'tie' }[w], player: 7, banker: 5 }));
const positions = road => road.map(c => [c.winner, c.row, c.column, c.ties]);

test('Big Road stacks wins, starts new columns on changes and attaches ties', () => {
    assert.deepEqual(positions(buildBigRoad(results('BBBPPTBP'))), [
        ['banker', 0, 0, 0], ['banker', 1, 0, 0], ['banker', 2, 0, 0],
        ['player', 0, 1, 0], ['player', 1, 1, 1], ['banker', 0, 2, 0], ['player', 0, 3, 0],
    ]);
});
test('leading and consecutive ties do not create false streaks', () => {
    assert.deepEqual(positions(buildBigRoad(results('TTBTB'))), [['banker', 0, 0, 3], ['banker', 1, 0, 0]]);
    assert.deepEqual(positions(buildBigRoad(results('TTT'))), [[null, 0, 0, 3]]);
    assert.deepEqual(buildBigRoad([]), []);
});
test('six-row dragon tails turn right and avoid colliding with older tails', () => {
    const road = buildBigRoad(results('BBBBBBBBPPPPPPPPB'));
    assert.deepEqual(road.slice(0, 8).map(c => [c.row, c.column]), [[0,0],[1,0],[2,0],[3,0],[4,0],[5,0],[5,1],[5,2]]);
    assert.deepEqual(road.slice(8,16).map(c => [c.row, c.column]), [[0,1],[1,1],[2,1],[3,1],[4,1],[4,2],[4,3],[4,4]]);
    assert.deepEqual([road[16].row, road[16].column], [0,2]);
});
test('Bead Plate fills columns top to bottom and scrolls complete columns', () => {
    const all = buildBeadPlate(results('BPTBPT'.repeat(13).slice(0,73)));
    assert.equal(all.length, 67);
    assert.deepEqual([all[0].hand, all[0].row, all[0].column], [7,0,0]);
    assert.deepEqual([all.at(-1).hand, all.at(-1).row, all.at(-1).column], [73,0,11]);
});
test('road building preserves inputs, pairs and naturals across long histories', () => {
    const input = Array.from({length:3000}, (_,i) => Object.freeze({winner:['banker','player','tie'][Math.floor(i*i/11)%3],natural:i%7===0,playerPair:i%5===0,bankerPair:i%9===0}));
    const road = buildBigRoad(Object.freeze(input));
    assert.equal(new Set(road.map(c => `${c.row}:${c.column}`)).size,road.length);
    assert.ok(road.every(c => c.row>=0&&c.row<6));
    assert.equal(road.length,input.filter(c => c.winner!=='tie').length);
    assert.deepEqual(buildBigRoad(input),road);
    assert.equal(road[0].natural,true);
});
