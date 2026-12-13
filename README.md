# Chess Engine Arena - Module 1 (Core Board & Legal Move Generator)

Starter codebase for **Chess Engine Arena**, built in modular stages so each layer is deterministic, testable, and ready for AI search (Module 2) and browser UI (Module 3).

## What Module 1 Includes
- `src/board.mjs`: Full 64-square board state, FEN parser/loader, attack detection, castling, en passant, promotion, and legal move filtering (`getLegalMoves()`).
- `tests/board.test.mjs`: Unit tests and **Perft** node-count verification (`depth 1 = 20`, `depth 2 = 400`, `depth 3 = 8902`).

## Verification & Proof
Run the test suite locally:

    npm test

Expected output:
- `starting position has 20 legal moves` - PASS
- `standard perft node counts match exact chess reference` (Perft 1 = 20, Perft 2 = 400, Perft 3 = 8902) - PASS
- `en passant capture is generated and legal` - PASS
