import { useState, useEffect, useRef, useCallback } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { io } from 'socket.io-client';
import { Chessboard } from 'react-chessboard';
import { Chess } from 'chess.js';
import './GamePage.css';

const API_BASE = 'http://localhost:3001';

function GamePage() {
  const { gameId } = useParams();
  const navigate = useNavigate();
  const socketRef = useRef(null);
  const chessRef = useRef(new Chess());

  const [gameInfo, setGameInfo] = useState(null);
  const [fen, setFen] = useState('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1');
  const [gameOver, setGameOver] = useState(null);
  const [error, setError] = useState('');

  // Load game info from sessionStorage
  useEffect(() => {
    const stored = sessionStorage.getItem('gameInfo');
    if (stored) {
      try {
        const data = JSON.parse(stored);
        if (String(data.gameId) === String(gameId)) {
          setGameInfo(data);
        }
      } catch {
        // ignore parse errors
      }
    }
  }, [gameId]);

  // Connect socket and listen for events
  useEffect(() => {
    const socket = io(API_BASE, { withCredentials: true });
    socketRef.current = socket;

    // If we haven't loaded game info yet, listen for game_start
    socket.on('game_start', (data) => {
      if (String(data.gameId) === String(gameId)) {
        setGameInfo(data);
        sessionStorage.setItem('gameInfo', JSON.stringify(data));
      }
    });

    socket.on('move_made', (data) => {
      if (String(data.gameId) === String(gameId)) {
        chessRef.current.load(data.fen);
        setFen(data.fen);
      }
    });

    socket.on('game_over', (data) => {
      if (String(data.gameId) === String(gameId)) {
        setGameOver(data);
      }
    });

    socket.on('move_error', (data) => {
      if (String(data.gameId) === String(gameId)) {
        setError(data.error);
        // Revert to current chess state
        setFen(chessRef.current.fen());
      }
    });

    return () => {
      socket.disconnect();
    };
  }, [gameId]);

  const onPieceDrop = useCallback((sourceSquare, targetSquare, piece) => {
    setError('');

    // Determine if promotion
    const isPromotion =
      piece[1] === 'P' &&
      ((piece[0] === 'w' && targetSquare[1] === '8') ||
       (piece[0] === 'b' && targetSquare[1] === '1'));

    const moveData = {
      from: sourceSquare,
      to: targetSquare,
      promotion: isPromotion ? 'q' : undefined,
    };

    // Validate locally with chess.js
    const result = chessRef.current.move(moveData);
    if (!result) return false;

    // Update local board immediately
    setFen(chessRef.current.fen());

    // Send to server
    socketRef.current?.emit('move', {
      gameId: Number(gameId),
      from: sourceSquare,
      to: targetSquare,
      promotion: isPromotion ? 'q' : undefined,
    });

    return true;
  }, [gameId]);

  const handleResign = () => {
    socketRef.current?.emit('resign', { gameId: Number(gameId) });
  };

  const handleBackToLobby = () => {
    sessionStorage.removeItem('gameInfo');
    navigate('/lobby');
  };

  // Derived state
  const chess = chessRef.current;
  const myColor = gameInfo?.color;
  const isMyTurn = gameInfo && (
    (myColor === 'white' && chess.turn() === 'w') ||
    (myColor === 'black' && chess.turn() === 'b')
  );
  const turnText = chess.turn() === 'w' ? 'White to move' : 'Black to move';
  const isInCheck = chess.inCheck();

  // Determine top/bottom players based on board orientation
  const topPlayer = myColor === 'white' ? gameInfo?.black : gameInfo?.white;
  const bottomPlayer = myColor === 'white' ? gameInfo?.white : gameInfo?.black;
  const topColor = myColor === 'white' ? 'black' : 'white';
  const bottomColor = myColor === 'white' ? 'white' : 'black';
  const topIsActive = (topColor === 'white' && chess.turn() === 'w') ||
                      (topColor === 'black' && chess.turn() === 'b');
  const bottomIsActive = !topIsActive;

  if (!gameInfo) {
    return (
      <div className="loading-game">
        <h2>Loading game...</h2>
        <p style={{ color: '#888' }}>Waiting for game data</p>
      </div>
    );
  }

  return (
    <div className="game-page">
      <div className="game-header">
        <h1>♟ Game #{gameId}</h1>
      </div>

      {/* Top player (opponent) */}
      <div className={`player-info ${topIsActive && !gameOver ? 'active' : ''}`}>
        <div>
          <span className="player-name">{topPlayer?.username}</span>
          <span className="player-elo"> ({topPlayer?.elo})</span>
        </div>
        <span className="player-color">{topColor === 'white' ? '♔' : '♚'}</span>
      </div>

      {/* Chess board */}
      <div className="board-container">
        <Chessboard
          position={fen}
          onPieceDrop={onPieceDrop}
          boardOrientation={myColor === 'black' ? 'black' : 'white'}
          boardWidth={560}
          arePiecesDraggable={!gameOver}
        />
      </div>

      {/* Bottom player (me) */}
      <div className={`player-info ${bottomIsActive && !gameOver ? 'active' : ''}`}>
        <div>
          <span className="player-name">{bottomPlayer?.username}</span>
          <span className="player-elo"> ({bottomPlayer?.elo})</span>
        </div>
        <span className="player-color">{bottomColor === 'white' ? '♔' : '♚'}</span>
      </div>

      {/* Game status */}
      <div className="game-status">
        {!gameOver && (
          <>
            <p className="turn-indicator">
              {isMyTurn ? '🟢 Your turn' : '⏳ Opponent\'s turn'} — {turnText}
            </p>
            {isInCheck && <p className="check-indicator">⚠ Check!</p>}
          </>
        )}
        {error && <p className="error-text">{error}</p>}
      </div>

      {/* Controls */}
      {!gameOver && (
        <div className="game-controls">
          <button className="btn btn-resign" onClick={handleResign}>
            Resign
          </button>
        </div>
      )}

      {/* Game over overlay */}
      {gameOver && <GameOverOverlay gameOver={gameOver} gameInfo={gameInfo} onBack={handleBackToLobby} />}
    </div>
  );
}

function GameOverOverlay({ gameOver, gameInfo, onBack }) {
  const { result, reason, whiteEloChange, blackEloChange } = gameOver;

  let resultText;
  if (result === '1-0') resultText = 'White wins!';
  else if (result === '0-1') resultText = 'Black wins!';
  else resultText = 'Draw!';

  const formatElo = (change) => {
    const sign = change > 0 ? '+' : '';
    return `${sign}${change}`;
  };

  return (
    <div className="game-over-overlay">
      <div className="game-over-modal">
        <h2>Game Over</h2>
        <p className="result-text">{resultText}</p>
        <p className="reason-text">{reason}</p>

        <div className="elo-changes">
          <div className="elo-change">
            <span>♔ {gameInfo.white?.username}</span>
            <span className={`elo-delta ${whiteEloChange >= 0 ? 'positive' : 'negative'}`}>
              {formatElo(whiteEloChange)}
            </span>
          </div>
          <div className="elo-change">
            <span>♚ {gameInfo.black?.username}</span>
            <span className={`elo-delta ${blackEloChange >= 0 ? 'positive' : 'negative'}`}>
              {formatElo(blackEloChange)}
            </span>
          </div>
        </div>

        <button className="btn btn-primary" onClick={onBack}>
          Back to Lobby
        </button>
      </div>
    </div>
  );
}

export default GamePage;

