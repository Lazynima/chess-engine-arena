import readline from 'node:readline';
import { ChessBoard } from './board.mjs';

const board = new ChessBoard();

function printBoard() {
  console.log('\n  a b c d e f g h');
  for (let r = 0; r < 8; r++) {
    let line = `${8 - r} `;
    for (let c = 0; c < 8; c++) {
      const p = board.squares[r * 8 + c];
      if (!p) {
        line += '. ';
      } else {
        line += (p.color === 'w' ? p.type.toUpperCase() : p.type) + ' ';
      }
    }
    console.log(line + (8 - r));
  }
  console.log('  a b c d e f g h\n');
}

const rl = readline.createInterface({ input: process.stdin, output: process.stdout });

function promptMove() {
  printBoard();
  const legal = board.getLegalMoves();
  if (legal.length === 0) {
    console.log(board.isInCheck(board.turn) ? 'Checkmate!' : 'Stalemate!');
    rl.close();
    return;
  }
  const side = board.turn === 'w' ? 'White' : 'Black';
  rl.question(`${side} to move (e.g. e2e4, or "quit"): `, (input) => {
    const cmd = input.trim().toLowerCase();
    if (cmd === 'quit') return rl.close();

    const match = legal.find((m) => {
      const uci = ChessBoard.indexToAlgebraic(m.from) + ChessBoard.indexToAlgebraic(m.to) + (m.promotion || '');
      return uci === cmd;
    });

    if (!match) {
      console.log('Illegal move. Try again (format: e2e4, or e7e8q for promotion).');
    } else {
      board.applyMove(match);
    }
    promptMove();
  });
}

promptMove();
