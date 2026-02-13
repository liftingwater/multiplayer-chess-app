const { Chess } = require('chess.js');
const db = require('./db');

// In-memory store of active games: gameId -> GameInstance
const activeGames = new Map();

/**
 * Calculate ELO change using standard formula (K=32).
 * @param {number} playerElo
 * @param {number} opponentElo
 * @param {number} score - 1 for win, 0 for loss, 0.5 for draw
 * @returns {number} ELO change (can be negative)
 */
function calculateEloChange(playerElo, opponentElo, score) {
  const expected = 1 / (1 + Math.pow(10, (opponentElo - playerElo) / 400));
  return Math.round(32 * (score - expected));
}

/**
 * Create a new game in the database and in memory.
 * @param {object} whitePlayer - { id, username, elo }
 * @param {object} blackPlayer - { id, username, elo }
 * @returns {object} game instance
 */
function createGame(whitePlayer, blackPlayer) {
  const result = db.prepare(
    'INSERT INTO games (white_id, black_id) VALUES (?, ?)'
  ).run(whitePlayer.id, blackPlayer.id);

  const gameId = result.lastInsertRowid;
  const chess = new Chess();

  const game = {
    id: gameId,
    chess,
    white: whitePlayer,
    black: blackPlayer,
    startedAt: Date.now(),
  };

  activeGames.set(Number(gameId), game);
  return game;
}

/**
 * Attempt a move in an active game.
 * @param {number} gameId
 * @param {number} userId
 * @param {object} moveData - { from, to, promotion? }
 * @returns {{ success: boolean, move?: object, error?: string }}
 */
function makeMove(gameId, userId, moveData) {
  const game = activeGames.get(gameId);
  if (!game) return { success: false, error: 'Game not found' };

  // Verify it's this player's turn
  const turn = game.chess.turn(); // 'w' or 'b'
  const isWhite = game.white.id === userId;
  const isBlack = game.black.id === userId;

  if (!isWhite && !isBlack) return { success: false, error: 'Not a player in this game' };
  if (turn === 'w' && !isWhite) return { success: false, error: 'Not your turn' };
  if (turn === 'b' && !isBlack) return { success: false, error: 'Not your turn' };

  try {
    const move = game.chess.move(moveData);
    if (!move) return { success: false, error: 'Illegal move' };
    return { success: true, move };
  } catch (e) {
    return { success: false, error: 'Illegal move' };
  }
}

/**
 * Check if the game is over (checkmate, stalemate, draw).
 * @param {number} gameId
 * @returns {{ over: boolean, result?: string, reason?: string }}
 */
function checkGameOver(gameId) {
  const game = activeGames.get(gameId);
  if (!game) return { over: false };

  if (game.chess.isCheckmate()) {
    const winner = game.chess.turn() === 'w' ? 'black' : 'white';
    return { over: true, result: winner === 'white' ? '1-0' : '0-1', reason: 'checkmate' };
  }
  if (game.chess.isStalemate()) {
    return { over: true, result: '1/2-1/2', reason: 'stalemate' };
  }
  if (game.chess.isDraw()) {
    return { over: true, result: '1/2-1/2', reason: 'draw' };
  }
  if (game.chess.isThreefoldRepetition()) {
    return { over: true, result: '1/2-1/2', reason: 'threefold repetition' };
  }
  if (game.chess.isInsufficientMaterial()) {
    return { over: true, result: '1/2-1/2', reason: 'insufficient material' };
  }
  return { over: false };
}

/**
 * Finalize a game: update DB with result, PGN, ELO changes.
 * @param {number} gameId
 * @param {string} result - '1-0', '0-1', or '1/2-1/2'
 * @returns {{ whiteEloChange: number, blackEloChange: number }}
 */
function finalizeGame(gameId, result) {
  const game = activeGames.get(gameId);
  if (!game) return { whiteEloChange: 0, blackEloChange: 0 };

  const whiteScore = result === '1-0' ? 1 : result === '0-1' ? 0 : 0.5;
  const blackScore = 1 - whiteScore;

  const whiteEloChange = calculateEloChange(game.white.elo, game.black.elo, whiteScore);
  const blackEloChange = calculateEloChange(game.black.elo, game.white.elo, blackScore);

  const pgn = game.chess.pgn();

  // Update game record
  db.prepare(`
    UPDATE games SET pgn = ?, result = ?, white_elo_change = ?, black_elo_change = ?, ended_at = datetime('now')
    WHERE id = ?
  `).run(pgn, result, whiteEloChange, blackEloChange, gameId);

  // Update player ELOs
  db.prepare('UPDATE users SET elo = elo + ? WHERE id = ?').run(whiteEloChange, game.white.id);
  db.prepare('UPDATE users SET elo = elo + ? WHERE id = ?').run(blackEloChange, game.black.id);

  // Remove from active games
  activeGames.delete(gameId);

  return { whiteEloChange, blackEloChange };
}

/**
 * Get an active game by ID.
 */
function getGame(gameId) {
  return activeGames.get(gameId) || null;
}

module.exports = {
  createGame,
  makeMove,
  checkGameOver,
  finalizeGame,
  getGame,
  calculateEloChange,
};

