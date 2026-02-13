const { Server } = require('socket.io');
const db = require('./db');
const game = require('./game');
const matchmaking = require('./matchmaking');

// Map userId -> socketId for active connections
const userSockets = new Map();

/**
 * Initialize Socket.IO on the HTTP server.
 * @param {import('http').Server} httpServer
 * @param {function} sessionMiddleware - Express session middleware
 */
function initSocket(httpServer, sessionMiddleware) {
  const io = new Server(httpServer, {
    cors: {
      origin: 'http://localhost:5173',
      credentials: true,
    },
  });

  // Share Express session with Socket.IO
  io.engine.use(sessionMiddleware);

  // Start the matchmaking loop
  matchmaking.startMatchmaking((player1, player2) => {
    handleMatchFound(io, player1, player2);
  });

  io.on('connection', (socket) => {
    const session = socket.request.session;
    if (!session || !session.userId) {
      socket.emit('error', { message: 'Not authenticated' });
      socket.disconnect(true);
      return;
    }

    const userId = session.userId;
    const user = db.prepare('SELECT id, username, elo FROM users WHERE id = ?').get(userId);
    if (!user) {
      socket.emit('error', { message: 'User not found' });
      socket.disconnect(true);
      return;
    }

    // Track this socket
    userSockets.set(userId, socket.id);
    socket.userId = userId;
    socket.user = user;

    console.log(`User connected: ${user.username} (${socket.id})`);

    // --- Matchmaking events ---

    socket.on('find_game', () => {
      // Refresh ELO from DB in case it changed
      const freshUser = db.prepare('SELECT id, username, elo FROM users WHERE id = ?').get(userId);
      if (!freshUser) return;

      const added = matchmaking.addToQueue({
        id: freshUser.id,
        username: freshUser.username,
        elo: freshUser.elo,
        socketId: socket.id,
      });

      if (added) {
        socket.emit('queue_joined', { message: 'Looking for opponent...' });
        // Try immediate match
        const match = matchmaking.findMatch();
        if (match) {
          handleMatchFound(io, match.player1, match.player2);
        }
      }
    });

    socket.on('cancel_find', () => {
      matchmaking.removeFromQueue(userId);
      socket.emit('queue_left', { message: 'Left matchmaking queue' });
    });

    // --- Game events ---

    socket.on('move', (data) => {
      const { gameId, from, to, promotion } = data;
      handleMove(io, socket, gameId, userId, { from, to, promotion });
    });

    socket.on('resign', (data) => {
      const { gameId } = data;
      handleResign(io, socket, gameId, userId);
    });

    // --- Disconnect ---

    socket.on('disconnect', () => {
      console.log(`User disconnected: ${user.username} (${socket.id})`);
      userSockets.delete(userId);
      matchmaking.removeFromQueue(userId);
    });
  });

  return io;
}

/**
 * Handle a match found between two players.
 */
function handleMatchFound(io, player1, player2) {
  // Randomly assign colors
  const isP1White = Math.random() < 0.5;
  const white = isP1White ? player1 : player2;
  const black = isP1White ? player2 : player1;

  const newGame = game.createGame(
    { id: white.userId, username: white.username, elo: white.elo },
    { id: black.userId, username: black.username, elo: black.elo }
  );

  const gameId = Number(newGame.id);

  // Notify both players
  const whiteSocket = io.sockets.sockets.get(white.socketId);
  const blackSocket = io.sockets.sockets.get(black.socketId);

  const gameInfo = {
    gameId,
    white: { id: white.userId, username: white.username, elo: white.elo },
    black: { id: black.userId, username: black.username, elo: black.elo },
  };

  if (whiteSocket) {
    whiteSocket.join(`game-${gameId}`);
    whiteSocket.emit('game_start', { ...gameInfo, color: 'white' });
  }
  if (blackSocket) {
    blackSocket.join(`game-${gameId}`);
    blackSocket.emit('game_start', { ...gameInfo, color: 'black' });
  }

  console.log(`Game ${gameId} started: ${white.username} (W) vs ${black.username} (B)`);
}

/**
 * Handle a move attempt.
 */
function handleMove(io, socket, gameId, userId, moveData) {
  const result = game.makeMove(gameId, userId, moveData);

  if (!result.success) {
    socket.emit('move_error', { gameId, error: result.error });
    return;
  }

  // Broadcast the move to the game room
  io.to(`game-${gameId}`).emit('move_made', {
    gameId,
    move: result.move,
    fen: game.getGame(gameId)?.chess.fen(),
  });

  // Check if game is over
  const gameOver = game.checkGameOver(gameId);
  if (gameOver.over) {
    endGame(io, gameId, gameOver.result, gameOver.reason);
  }
}

/**
 * Handle a resignation.
 */
function handleResign(io, socket, gameId, userId) {
  const activeGame = game.getGame(gameId);
  if (!activeGame) {
    socket.emit('error', { message: 'Game not found' });
    return;
  }

  const isWhite = activeGame.white.id === userId;
  const isBlack = activeGame.black.id === userId;
  if (!isWhite && !isBlack) {
    socket.emit('error', { message: 'Not a player in this game' });
    return;
  }

  // The resigning player loses
  const result = isWhite ? '0-1' : '1-0';
  endGame(io, gameId, result, 'resignation');
}

/**
 * End a game: finalize in DB, notify players.
 */
function endGame(io, gameId, result, reason) {
  const activeGame = game.getGame(gameId);
  if (!activeGame) return;

  const { whiteEloChange, blackEloChange } = game.finalizeGame(gameId, result);

  io.to(`game-${gameId}`).emit('game_over', {
    gameId,
    result,
    reason,
    whiteEloChange,
    blackEloChange,
  });

  // Clean up the room
  io.in(`game-${gameId}`).socketsLeave(`game-${gameId}`);
}

module.exports = { initSocket };

