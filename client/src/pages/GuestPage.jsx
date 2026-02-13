import { useState, useMemo } from 'react';
import { Link } from 'react-router-dom';
import { Chessboard } from 'react-chessboard';
import { Chess } from 'chess.js';
import './GuestPage.css';

function GuestPage() {
  const [game, setGame] = useState(new Chess());
  const [gameOver, setGameOver] = useState(null);

  const turn = game.turn();
  const turnLabel = turn === 'w' ? 'White' : 'Black';
  const inCheck = game.isCheck();

  const statusText = useMemo(() => {
    if (gameOver) return null;
    if (inCheck) return `${turnLabel} is in check!`;
    return `${turnLabel} to move`;
  }, [gameOver, inCheck, turnLabel]);

  function getGameOverMessage(g) {
    if (g.isCheckmate()) {
      const winner = g.turn() === 'w' ? 'Black' : 'White';
      return `Checkmate! ${winner} wins`;
    }
    if (g.isStalemate()) return 'Stalemate — Draw';
    if (g.isThreefoldRepetition()) return 'Threefold Repetition — Draw';
    if (g.isInsufficientMaterial()) return 'Insufficient Material — Draw';
    if (g.isDrawByFiftyMoves()) return 'Fifty-Move Rule — Draw';
    if (g.isDraw()) return 'Draw';
    return 'Game Over';
  }

  function onPieceDrop({ sourceSquare, targetSquare }) {
    if (gameOver) return false;

    const gameCopy = new Chess(game.fen());
    try {
      gameCopy.move({
        from: sourceSquare,
        to: targetSquare,
        promotion: 'q',
      });
    } catch {
      return false;
    }

    setGame(gameCopy);

    if (gameCopy.isGameOver()) {
      setGameOver(getGameOverMessage(gameCopy));
    }

    return true;
  }

  function handleNewGame() {
    setGame(new Chess());
    setGameOver(null);
  }

  return (
    <div className="guest-page">
      <div className="guest-header">
        <h1>♟ Local Game</h1>
      </div>

      <p className={`guest-status ${inCheck && !gameOver ? 'in-check' : ''}`}>
        {statusText}
      </p>

      <div className="guest-board-wrapper">
        <Chessboard
          options={{
            id: 'guest-board',
            position: game.fen(),
            onPieceDrop,
            boardOrientation: 'white',
            animationDurationInMs: 200,
          }}
        />

        {gameOver && (
          <div className="guest-game-over-overlay">
            <div className="guest-game-over-content">
              <p className="guest-game-over-text">{gameOver}</p>
              <button className="btn btn-primary" onClick={handleNewGame}>
                New Game
              </button>
            </div>
          </div>
        )}
      </div>

      <div className="guest-actions">
        <button className="btn btn-secondary" onClick={handleNewGame}>
          New Game
        </button>
        <Link to="/" className="btn btn-secondary">
          Back to Home
        </Link>
      </div>
    </div>
  );
}

export default GuestPage;
