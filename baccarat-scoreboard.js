// Casino roadmaps record completed results; they do not predict future hands.
export function buildBigRoad(results, rows = 6) {
    const cells = [];
    const occupied = new Set();
    let last = null, startColumn = 0, tail = false, leadingTies = 0;
    results.forEach((result, index) => {
        if (result.winner === 'tie') {
            if (last) last.ties++;
            else leadingTies++;
            return;
        }
        let row = 0, column = 0;
        if (last && last.winner === result.winner) {
            row = last.row; column = last.column;
            if (!tail && row + 1 < rows && !occupied.has(`${row + 1}:${column}`)) row++;
            else { column++; tail = true; }
            while (occupied.has(`${row}:${column}`)) column++;
        } else if (last) {
            column = startColumn + 1;
            while (occupied.has(`0:${column}`)) column++;
            startColumn = column; tail = false;
        }
        last = { ...result, row, column, ties: cells.length ? 0 : leadingTies, hand: index + 1 };
        occupied.add(`${row}:${column}`); cells.push(last);
    });
    if (!cells.length && leadingTies) cells.push({ row: 0, column: 0, winner: null, ties: leadingTies, hand: 1 });
    return cells;
}

export function buildBeadPlate(results, columns = 12, rows = 6) {
    const startColumn = Math.max(0, Math.floor((results.length - 1) / rows) - columns + 1);
    return results.slice(startColumn * rows).map((result, index) => ({
        ...result, row: index % rows, column: Math.floor(index / rows), hand: startColumn * rows + index + 1,
    }));
}
