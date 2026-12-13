import test from 'node:test';
import assert from 'node:assert/strict';
import { ChessBoard, START_FEN, perft } from '../src/board.mjs';

test('starting position has 20 legal moves', () => {
  const board = new ChessBoard(START_FEN);
  assert.equal(board.getLegalMoves().length, 20);
});

test('standard perft node counts match exact chess reference', () => {
  const board = new ChessBoard(START_FEN);
  assert.equal(perft(board, 1), 20);
  assert.equal(perft(board, 2), 400);
  assert.equal(perft(board, 3), 8902);
});

test('en passant capture is generated and legal', () => {
  const board = new ChessBoard('rnbqkbnr/ppp1pppp/8/3pP3/8/8/PPPP1PPP/RNBQKBNR w KQkq d6 0 2');
  const moves = board.getLegalMoves();
  const epMove = moves.find(
    (m) => ChessBoard.indexToAlgebraic(m.from) === 'e5' && ChessBoard.indexToAlgebraic(m.to) === 'd6'
  );
  assert.ok(epMove, 'Expected e5xd6 en passant move');
  assert.equal(epMove.isEnPassant, true);
});
