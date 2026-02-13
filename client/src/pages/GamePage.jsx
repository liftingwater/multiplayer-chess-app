import { useParams } from 'react-router-dom';

function GamePage() {
  const { gameId } = useParams();

  return (
    <div style={{ textAlign: 'center', marginTop: '4rem' }}>
      <h1>Game {gameId}</h1>
      <p style={{ color: '#888' }}>Chess gameplay coming soon...</p>
    </div>
  );
}

export default GamePage;

