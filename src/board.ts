export type Color = 'w' | 'b';
export type PieceType = 'p' | 'n' | 'b' | 'r' | 'q' | 'k';

export interface Piece {
  color: Color;
  type: PieceType;
}

export interface CastlingRights {
  wK: boolean;
  wQ: boolean;
  bK: boolean;
  bQ: boolean;
}

export interface Move {
  from: number;
  to: number;
  promotion?: PieceType;
  isCastle?: 'K' | 'Q' | 'k' | 'q';
  isEnPassant?: boolean;
}

const PIECE_FROM_CHAR: Record<string, Piece> = {
  P: { color: 'w', type: 'p' },
  N: { color: 'w', type: 'n' },
  B: { color: 'w', type: 'b' },
  R: { color: 'w', type: 'r' },
  Q: { color: 'w', type: 'q' },
  K: { color: 'w', type: 'k' },
  p: { color: 'b', type: 'p' },
  n: { color: 'b', type: 'n' },
  b: { color: 'b', type: 'b' },
  r: { color: 'b', type: 'r' },
  q: { color: 'b', type: 'q' },
  k: { color: 'b', type: 'k' },
};

export const START_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

export class ChessBoard {
  squares: (Piece | null)[];
  turn: Color;
  castling: CastlingRights;
  enPassant: number | null;
  halfmoveClock: number;
  fullmoveNumber: number;

  constructor(fen: string = START_FEN) {
    this.squares = Array<Piece | null>(64).fill(null);
    this.turn = 'w';
    this.castling = { wK: false, wQ: false, bK: false, bQ: false };
    this.enPassant = null;
    this.halfmoveClock = 0;
    this.fullmoveNumber = 1;
    this.loadFEN(fen);
  }

  loadFEN(fen: string): void {
    const parts = fen.trim().split(/\s+/);
    if (parts.length < 4) {
      throw new Error(`Invalid FEN: "${fen}"`);
    }
    const [placement, activeColor, castlingStr, epStr, halfStr, fullStr] = parts;
    const ranks = placement.split('/');
    if (ranks.length !== 8) {
      throw new Error(`Invalid FEN rank count: "${placement}"`);
    }

    const nextSquares = Array<Piece | null>(64).fill(null);
    for (let r = 0; r < 8; r++) {
      let file = 0;
      for (const ch of ranks[r]) {
        if (ch >= '1' && ch <= '8') {
          file += Number(ch);
        } else if (ch in PIECE_FROM_CHAR) {
          if (file > 7) throw new Error(`FEN rank overflow on rank ${8 - r}`);
          nextSquares[r * 8 + file] = { ...PIECE_FROM_CHAR[ch] };
          file++;
        } else {
          throw new Error(`Invalid FEN character "${ch}"`);
        }
      }
      if (file !== 8) {
        throw new Error(`Invalid FEN file sum on rank ${8 - r}`);
      }
    }

    this.squares = nextSquares;
    this.turn = activeColor === 'b' ? 'b' : 'w';
    this.castling = {
      wK: castlingStr.includes('K'),
      wQ: castlingStr.includes('Q'),
      bK: castlingStr.includes('k'),
      bQ: castlingStr.includes('q'),
    };
    this.enPassant = epStr && epStr !== '-' ? ChessBoard.algebraicToIndex(epStr) : null;
    this.halfmoveClock = halfStr ? Number(halfStr) : 0;
    this.fullmoveNumber = fullStr ? Number(fullStr) : 1;
  }

  static algebraicToIndex(sq: string): number {
    if (!/^[a-h][1-8]$/.test(sq)) {
      throw new Error(`Invalid square: "${sq}"`);
    }
    const file = sq.charCodeAt(0) - 'a'.charCodeAt(0);
    const rank = Number(sq[1]);
    const row = 8 - rank;
    return row * 8 + file;
  }

  static indexToAlgebraic(idx: number): string {
    const row = Math.floor(idx / 8);
    const col = idx % 8;
    const fileChar = String.fromCharCode('a'.charCodeAt(0) + col);
    const rankNum = 8 - row;
    return `${fileChar}${rankNum}`;
  }

  clone(): ChessBoard {
    const copy = new ChessBoard();
    copy.squares = this.squares.map((p) => (p ? { ...p } : null));
    copy.turn = this.turn;
    copy.castling = { ...this.castling };
    copy.enPassant = this.enPassant;
    copy.halfmoveClock = this.halfmoveClock;
    copy.fullmoveNumber = this.fullmoveNumber;
    return copy;
  }

  findKing(color: Color): number {
    for (let i = 0; i < 64; i++) {
      const p = this.squares[i];
      if (p && p.color === color && p.type === 'k') return i;
    }
    return -1;
  }

  isSquareAttacked(targetIdx: number, byColor: Color): boolean {
    const targetRow = Math.floor(targetIdx / 8);
    const targetCol = targetIdx % 8;

    const pawnDir = byColor === 'w' ? 1 : -1;
    const pawnSourceRow = targetRow + pawnDir;
    if (pawnSourceRow >= 0 && pawnSourceRow < 8) {
      for (const dc of [-1, 1]) {
        const sc = targetCol + dc;
        if (sc >= 0 && sc < 8) {
          const p = this.squares[pawnSourceRow * 8 + sc];
          if (p && p.color === byColor && p.type === 'p') return true;
        }
      }
    }

    const knightOffsets = [
      [-2, -1], [-2, 1], [-1, -2], [-1, 2],
      [1, -2], [1, 2], [2, -1], [2, 1],
    ];
    for (const [dr, dc] of knightOffsets) {
      const r = targetRow + dr;
      const c = targetCol + dc;
      if (r >= 0 && r < 8 && c >= 0 && c < 8) {
        const p = this.squares[r * 8 + c];
        if (p && p.color === byColor && p.type === 'n') return true;
      }
    }

    for (let dr = -1; dr <= 1; dr++) {
      for (let dc = -1; dc <= 1; dc++) {
        if (dr === 0 && dc === 0) continue;
        const r = targetRow + dr;
        const c = targetCol + dc;
        if (r >= 0 && r < 8 && c >= 0 && c < 8) {
          const p = this.squares[r * 8 + c];
          if (p && p.color === byColor && p.type === 'k') return true;
        }
      }
    }

    const orthoDirs = [[-1, 0], [1, 0], [0, -1], [0, 1]];
    for (const [dr, dc] of orthoDirs) {
      let r = targetRow + dr;
      let c = targetCol + dc;
      while (r >= 0 && r < 8 && c >= 0 && c < 8) {
        const p = this.squares[r * 8 + c];
        if (p) {
          if (p.color === byColor && (p.type === 'r' || p.type === 'q')) return true;
          break;
        }
        r += dr;
        c += dc;
      }
    }

    const diagDirs = [[-1, -1], [-1, 1], [1, -1], [1, 1]];
    for (const [dr, dc] of diagDirs) {
      let r = targetRow + dr;
      let c = targetCol + dc;
      while (r >= 0 && r < 8 && c >= 0 && c < 8) {
        const p = this.squares[r * 8 + c];
        if (p) {
          if (p.color === byColor && (p.type === 'b' || p.type === 'q')) return true;
          break;
        }
        r += dr;
        c += dc;
      }
    }

    return false;
  }

  isInCheck(color: Color): boolean {
    const kingIdx = this.findKing(color);
    if (kingIdx === -1) return false;
    const enemy: Color = color === 'w' ? 'b' : 'w';
    return this.isSquareAttacked(kingIdx, enemy);
  }

  generatePseudoLegalMoves(): Move[] {
    const moves: Move[] = [];
    const us = this.turn;
    const enemy: Color = us === 'w' ? 'b' : 'w';

    for (let idx = 0; idx < 64; idx++) {
      const piece = this.squares[idx];
      if (!piece || piece.color !== us) continue;

      const row = Math.floor(idx / 8);
      const col = idx % 8;

      if (piece.type === 'p') {
        const dir = us === 'w' ? -1 : 1;
        const startRow = us === 'w' ? 6 : 1;
        const promoRow = us === 'w' ? 0 : 7;

        const oneStep = (row + dir) * 8 + col;
        if (row + dir >= 0 && row + dir < 8 && !this.squares[oneStep]) {
          if (row + dir === promoRow) {
            for (const promo of ['q', 'r', 'b', 'n'] as PieceType[]) {
              moves.push({ from: idx, to: oneStep, promotion: promo });
            }
          } else {
            moves.push({ from: idx, to: oneStep });
            const twoStep = (row + dir * 2) * 8 + col;
            if (row === startRow && !this.squares[twoStep]) {
              moves.push({ from: idx, to: twoStep });
            }
          }
        }

        for (const dc of [-1, 1]) {
          const nc = col + dc;
          const nr = row + dir;
          if (nc < 0 || nc > 7 || nr < 0 || nr > 7) continue;
          const targetIdx = nr * 8 + nc;
          const targetPiece = this.squares[targetIdx];

          if (targetPiece && targetPiece.color === enemy) {
            if (nr === promoRow) {
              for (const promo of ['q', 'r', 'b', 'n'] as PieceType[]) {
                moves.push({ from: idx, to: targetIdx, promotion: promo });
              }
            } else {
              moves.push({ from: idx, to: targetIdx });
            }
          } else if (this.enPassant === targetIdx) {
            moves.push({ from: idx, to: targetIdx, isEnPassant: true });
          }
        }
      } else if (piece.type === 'n') {
        const offsets = [
          [-2, -1], [-2, 1], [-1, -2], [-1, 2],
          [1, -2], [1, 2], [2, -1], [2, 1],
        ];
        for (const [dr, dc] of offsets) {
          const nr = row + dr;
          const nc = col + dc;
          if (nr >= 0 && nr < 8 && nc >= 0 && nc < 8) {
            const to = nr * 8 + nc;
            const dest = this.squares[to];
            if (!dest || dest.color !== us) moves.push({ from: idx, to });
          }
        }
      } else if (piece.type === 'b' || piece.type === 'r' || piece.type === 'q') {
        const dirs: number[][] = [];
        if (piece.type === 'b' || piece.type === 'q') {
          dirs.push([-1, -1], [-1, 1], [1, -1], [1, 1]);
        }
        if (piece.type === 'r' || piece.type === 'q') {
          dirs.push([-1, 0], [1, 0], [0, -1], [0, 1]);
        }
        for (const [dr, dc] of dirs) {
          let nr = row + dr;
          let nc = col + dc;
          while (nr >= 0 && nr < 8 && nc >= 0 && nc < 8) {
            const to = nr * 8 + nc;
            const dest = this.squares[to];
            if (!dest) {
              moves.push({ from: idx, to });
            } else {
              if (dest.color !== us) moves.push({ from: idx, to });
              break;
            }
            nr += dr;
            nc += dc;
          }
        }
      } else if (piece.type === 'k') {
        for (let dr = -1; dr <= 1; dr++) {
          for (let dc = -1; dc <= 1; dc++) {
            if (dr === 0 && dc === 0) continue;
            const nr = row + dr;
            const nc = col + dc;
            if (nr >= 0 && nr < 8 && nc >= 0 && nc < 8) {
              const to = nr * 8 + nc;
              const dest = this.squares[to];
              if (!dest || dest.color !== us) moves.push({ from: idx, to });
            }
          }
        }

        if (us === 'w' && idx === ChessBoard.algebraicToIndex('e1') && !this.isInCheck('w')) {
          if (
            this.castling.wK &&
            !this.squares[ChessBoard.algebraicToIndex('f1')] &&
            !this.squares[ChessBoard.algebraicToIndex('g1')] &&
            !this.isSquareAttacked(ChessBoard.algebraicToIndex('f1'), 'b') &&
            !this.isSquareAttacked(ChessBoard.algebraicToIndex('g1'), 'b')
          ) {
            moves.push({ from: idx, to: ChessBoard.algebraicToIndex('g1'), isCastle: 'K' });
          }
          if (
            this.castling.wQ &&
            !this.squares[ChessBoard.algebraicToIndex('d1')] &&
            !this.squares[ChessBoard.algebraicToIndex('c1')] &&
            !this.squares[ChessBoard.algebraicToIndex('b1')] &&
            !this.isSquareAttacked(ChessBoard.algebraicToIndex('d1'), 'b') &&
            !this.isSquareAttacked(ChessBoard.algebraicToIndex('c1'), 'b')
          ) {
            moves.push({ from: idx, to: ChessBoard.algebraicToIndex('c1'), isCastle: 'Q' });
          }
        } else if (us === 'b' && idx === ChessBoard.algebraicToIndex('e8') && !this.isInCheck('b')) {
          if (
            this.castling.bK &&
            !this.squares[ChessBoard.algebraicToIndex('f8')] &&
            !this.squares[ChessBoard.algebraicToIndex('g8')] &&
            !this.isSquareAttacked(ChessBoard.algebraicToIndex('f8'), 'w') &&
            !this.isSquareAttacked(ChessBoard.algebraicToIndex('g8'), 'w')
          ) {
            moves.push({ from: idx, to: ChessBoard.algebraicToIndex('g8'), isCastle: 'k' });
          }
          if (
            this.castling.bQ &&
            !this.squares[ChessBoard.algebraicToIndex('d8')] &&
            !this.squares[ChessBoard.algebraicToIndex('c8')] &&
            !this.squares[ChessBoard.algebraicToIndex('b8')] &&
            !this.isSquareAttacked(ChessBoard.algebraicToIndex('d8'), 'w') &&
            !this.isSquareAttacked(ChessBoard.algebraicToIndex('c8'), 'w')
          ) {
            moves.push({ from: idx, to: ChessBoard.algebraicToIndex('c8'), isCastle: 'q' });
          }
        }
      }
    }

    return moves;
  }

  applyMove(move: Move): void {
    const mover = this.squares[move.from];
    if (!mover) {
      throw new Error(`No piece at square ${ChessBoard.indexToAlgebraic(move.from)}`);
    }

    const captured = this.squares[move.to];
    this.squares[move.to] = move.promotion ? { color: mover.color, type: move.promotion } : mover;
    this.squares[move.from] = null;

    if (move.isEnPassant) {
      const capturedPawnRow = Math.floor(move.from / 8);
      const capturedPawnCol = move.to % 8;
      this.squares[capturedPawnRow * 8 + capturedPawnCol] = null;
    }

    if (move.isCastle === 'K') {
      this.squares[ChessBoard.algebraicToIndex('f1')] = this.squares[ChessBoard.algebraicToIndex('h1')];
      this.squares[ChessBoard.algebraicToIndex('h1')] = null;
    } else if (move.isCastle === 'Q') {
      this.squares[ChessBoard.algebraicToIndex('d1')] = this.squares[ChessBoard.algebraicToIndex('a1')];
      this.squares[ChessBoard.algebraicToIndex('a1')] = null;
    } else if (move.isCastle === 'k') {
      this.squares[ChessBoard.algebraicToIndex('f8')] = this.squares[ChessBoard.algebraicToIndex('h8')];
      this.squares[ChessBoard.algebraicToIndex('h8')] = null;
    } else if (move.isCastle === 'q') {
      this.squares[ChessBoard.algebraicToIndex('d8')] = this.squares[ChessBoard.algebraicToIndex('a8')];
      this.squares[ChessBoard.algebraicToIndex('a8')] = null;
    }

    if (mover.type === 'k') {
      if (mover.color === 'w') {
        this.castling.wK = false;
        this.castling.wQ = false;
      } else {
        this.castling.bK = false;
        this.castling.bQ = false;
      }
    }
    if (move.from === ChessBoard.algebraicToIndex('h1') || move.to === ChessBoard.algebraicToIndex('h1')) {
      this.castling.wK = false;
    }
    if (move.from === ChessBoard.algebraicToIndex('a1') || move.to === ChessBoard.algebraicToIndex('a1')) {
      this.castling.wQ = false;
    }
    if (move.from === ChessBoard.algebraicToIndex('h8') || move.to === ChessBoard.algebraicToIndex('h8')) {
      this.castling.bK = false;
    }
    if (move.from === ChessBoard.algebraicToIndex('a8') || move.to === ChessBoard.algebraicToIndex('a8')) {
      this.castling.bQ = false;
    }

    if (mover.type === 'p' && Math.abs(move.to - move.from) === 16) {
      this.enPassant = (move.from + move.to) / 2;
    } else {
      this.enPassant = null;
    }

    if (mover.type === 'p' || captured || move.isEnPassant) {
      this.halfmoveClock = 0;
    } else {
      this.halfmoveClock += 1;
    }

    if (this.turn === 'b') {
      this.fullmoveNumber += 1;
    }
    this.turn = this.turn === 'w' ? 'b' : 'w';
  }

  getLegalMoves(): Move[] {
    const moverColor = this.turn;
    const legal: Move[] = [];
    for (const candidate of this.generatePseudoLegalMoves()) {
      const next = this.clone();
      next.applyMove(candidate);
      if (!next.isInCheck(moverColor)) {
        legal.push(candidate);
      }
    }
    return legal;
  }
}

export function perft(board: ChessBoard, depth: number): number {
  if (depth === 0) return 1;
  const moves = board.getLegalMoves();
  if (depth === 1) return moves.length;

  let nodes = 0;
  for (const move of moves) {
    const next = board.clone();
    next.applyMove(move);
    nodes += perft(next, depth - 1);
  }
  return nodes;
}
