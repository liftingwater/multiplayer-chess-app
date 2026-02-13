import { useState, useEffect, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { io } from 'socket.io-client';
import './LobbyPage.css';

const API_BASE = 'http://localhost:3001';

function LobbyPage() {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);
  const [finding, setFinding] = useState(false);
  const socketRef = useRef(null);
  const navigate = useNavigate();

  useEffect(() => {
    // Check if user is logged in
    fetch(`${API_BASE}/api/auth/me`, { credentials: 'include' })
      .then((res) => {
        if (!res.ok) throw new Error('Not authenticated');
        return res.json();
      })
      .then((data) => {
        setUser(data.user);
        setLoading(false);
      })
      .catch(() => {
        navigate('/auth');
      });
  }, [navigate]);

  useEffect(() => {
    if (!user) return;

    const socket = io(API_BASE, { withCredentials: true });
    socketRef.current = socket;

    socket.on('game_start', (data) => {
      setFinding(false);
      sessionStorage.setItem('gameInfo', JSON.stringify(data));
      navigate(`/game/${data.gameId}`);
    });

    return () => {
      socket.disconnect();
    };
  }, [user, navigate]);

  const handleFindGame = () => {
    if (finding) {
      socketRef.current?.emit('cancel_find');
      setFinding(false);
    } else {
      socketRef.current?.emit('find_game');
      setFinding(true);
    }
  };

  const handleLogout = async () => {
    await fetch(`${API_BASE}/api/auth/logout`, {
      method: 'POST',
      credentials: 'include',
    });
    navigate('/');
  };

  if (loading) {
    return (
      <div className="lobby-page">
        <p>Loading...</p>
      </div>
    );
  }

  return (
    <div className="lobby-page">
      <div className="lobby-header">
        <h1>♟ Lobby</h1>
        <button className="btn btn-small" onClick={handleLogout}>
          Logout
        </button>
      </div>
      <div className="user-info">
        <p className="username">{user.username}</p>
        <p className="elo">ELO: {user.elo}</p>
      </div>
      <button
        className={`btn ${finding ? 'btn-cancel' : 'btn-primary'} btn-large`}
        onClick={handleFindGame}
      >
        {finding ? 'Cancel Search' : 'Find Game'}
      </button>
      {finding && <p className="searching-text">Searching for opponent...</p>}
    </div>
  );
}

export default LobbyPage;

