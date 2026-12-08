# GatherPlay Human Bingo — Host Guide

## Before the event

1. Open the GatherPlay site on a laptop and choose **Host access**.
2. Enter the host PIN from your event organizer. Leave the room code blank to create a new room.
3. Enter the event name and maximum number of winners, then create the room.
4. Keep the **Host Control Panel** open. Copy the six-character room code.
5. Open **Big screen** on the projector/TV. Keep this page visible for the QR code, join code, player count, timer, and approved winners.
6. Ask participants to scan the QR code or open the site and enter the room code.

## During the game

1. Players enter their name and receive a unique four-digit player code and a shuffled 5×5 card.
2. Explain that the FREE center square is already complete.
3. For each other square, players find a real person who matches the prompt and ask for that person's four-digit code.
4. A player taps the square, enters the other person's code, and confirms. A code can only be used once on that player's card; players cannot use their own code.
5. When a valid row, column, or diagonal is completed, the claim appears in the Host Control Panel.
6. Review the claim and choose **Approve** or **Reject**. Only approved wins appear on the Big Screen.
7. Use Pause/Resume for breaks. End the game when the activity is over.

## Reset / end of event

- **Reset for next round** clears win history, returns the room to the lobby, and deals fresh shuffled cards to the players who remain.
- **End game** closes the current round. Do not reset until you are ready to begin another round.
- Remove duplicate or inappropriate player names from the player list.

## Network contingency

- Keep the printable card at public/human-bingo-printable.html available before the event.
- If Realtime disconnects, GatherPlay automatically switches to HTTP polling every three seconds while the connection is down.
- If venue internet is completely unavailable, switch to the paper cards. Players can write the matching person's name or four-digit code in each square and show a completed line to the host for manual validation.

## Capacity and operational checks

- The Host Control Panel and Big Screen use Supabase Realtime (normally two concurrent connections per room). Player phones poll their own state every three seconds and update immediately after a mark submission. Host/display reconnect fallback also polls every three seconds.
- Supabase Free currently allows 200 concurrent Realtime connections and 100 messages per second. Keep headroom for reconnects; choose Pro for an expected crowd approaching or exceeding the Free limit.
- Before doors open, confirm /api/health reports ready: true, run a test join from a second phone, mark a square using a second player's code, approve one test win, and confirm the display updates.
- Keep the host PIN and server-only Supabase service key private. Never paste them into a public event chat or display screen.
