import { Link } from 'react-router-dom';
import './LandingPage.css';

function LandingPage() {
  return (
    <div className="landing-page">
      <h1>♟ Chess Online</h1>
      <p className="subtitle">Play chess with friends or find an opponent</p>
      <div className="landing-buttons">
        <Link to="/guest" className="btn btn-secondary">
          Play as Guest
        </Link>
        <Link to="/auth" className="btn btn-primary">
          Login / Register
        </Link>
      </div>
    </div>
  );
}

export default LandingPage;

