/**
 * ELO-based matchmaking queue.
 *
 * Players join the queue with their ELO. The system tries to match players
 * whose ELO difference is within a threshold that starts at 100 and expands
 * by 100 every 10 seconds, up to a maximum of 500.
 */

const INITIAL_THRESHOLD = 100;
const THRESHOLD_INCREMENT = 100;
const THRESHOLD_INTERVAL_MS = 10000; // 10 seconds
const MAX_THRESHOLD = 500;

// Queue entries: Map<userId, { userId, username, elo, joinedAt, socketId }>
const queue = new Map();

let matchCheckInterval = null;

/**
 * Add a player to the matchmaking queue.
 * @param {object} player - { id, username, elo, socketId }
 * @returns {boolean} true if added, false if already in queue
 */
function addToQueue(player) {
  if (queue.has(player.id)) return false;
  queue.set(player.id, {
    userId: player.id,
    username: player.username,
    elo: player.elo,
    socketId: player.socketId,
    joinedAt: Date.now(),
  });
  return true;
}

/**
 * Remove a player from the matchmaking queue.
 * @param {number} userId
 * @returns {boolean} true if removed
 */
function removeFromQueue(userId) {
  return queue.delete(userId);
}

/**
 * Check if a player is in the queue.
 */
function isInQueue(userId) {
  return queue.has(userId);
}

/**
 * Get the current threshold for a player based on how long they've been waiting.
 */
function getThreshold(entry) {
  const waitTime = Date.now() - entry.joinedAt;
  const expansions = Math.floor(waitTime / THRESHOLD_INTERVAL_MS);
  return Math.min(INITIAL_THRESHOLD + expansions * THRESHOLD_INCREMENT, MAX_THRESHOLD);
}

/**
 * Try to find a match among queued players.
 * Returns the first valid pair found, or null.
 * @returns {{ player1: object, player2: object } | null}
 */
function findMatch() {
  const entries = Array.from(queue.values());
  if (entries.length < 2) return null;

  // Sort by join time so longest-waiting players get priority
  entries.sort((a, b) => a.joinedAt - b.joinedAt);

  for (let i = 0; i < entries.length; i++) {
    const p1 = entries[i];
    const threshold1 = getThreshold(p1);

    for (let j = i + 1; j < entries.length; j++) {
      const p2 = entries[j];
      const threshold2 = getThreshold(p2);
      const eloDiff = Math.abs(p1.elo - p2.elo);

      // Both players must accept the ELO difference
      if (eloDiff <= threshold1 && eloDiff <= threshold2) {
        // Remove both from queue
        queue.delete(p1.userId);
        queue.delete(p2.userId);
        return { player1: p1, player2: p2 };
      }
    }
  }

  return null;
}

/**
 * Start the periodic match-checking loop.
 * @param {function} onMatch - callback(player1, player2) when a match is found
 */
function startMatchmaking(onMatch) {
  if (matchCheckInterval) return;
  matchCheckInterval = setInterval(() => {
    let match;
    // Find all possible matches in this tick
    while ((match = findMatch()) !== null) {
      onMatch(match.player1, match.player2);
    }
  }, 2000); // Check every 2 seconds
}

/**
 * Stop the matchmaking loop.
 */
function stopMatchmaking() {
  if (matchCheckInterval) {
    clearInterval(matchCheckInterval);
    matchCheckInterval = null;
  }
}

/**
 * Get queue size (for debugging/monitoring).
 */
function getQueueSize() {
  return queue.size;
}

module.exports = {
  addToQueue,
  removeFromQueue,
  isInQueue,
  findMatch,
  startMatchmaking,
  stopMatchmaking,
  getQueueSize,
};

