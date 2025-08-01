// gameManager.js

// Define the main gameManager object on the window
window.gameManager = (() => {
    let playerColors = []; // This will now be set dynamically by initializeGame based on fixed color order
    let currentPlayerIndex = 0;
    let lastRolledNumber = 0;
    let canRollDice = true;
    let canMovePiece = false;
    let hasMovedPieceThisTurn = false;

    // Define a fixed order of colors for turns
    const fixedTurnOrder = ['blue', 'red', 'green', 'yellow'];

    // --- DOM Elements ---
    // This will be populated after the game screen is visible and initializeGame is called
    let diceIframes = [];

    // --- Helper Functions ---

    /**
     * Initializes the game manager with the selected player colors.
     * This function should be called once the game starts from the main script.
     * @param {string[]} selectedActiveColors - An array of colors for the active players, as selected on homepage.
     */
    function initializeGame(selectedActiveColors) {
        // Filter the fixed turn order to include only the colors that are active in this game
        playerColors = fixedTurnOrder.filter(color => selectedActiveColors.includes(color));

        currentPlayerIndex = 0; // Always start with the first player in the newly ordered list
        canRollDice = true;
        canMovePiece = false;
        hasMovedPieceThisTurn = false;
        lastRolledNumber = 0; // Reset the last rolled number

        // Get dice iframes AFTER the game screen is made visible
        diceIframes = document.querySelectorAll('.dice-frame');

        // Hide dice holders for unselected colors
        const allDiceHolders = document.querySelectorAll('.dice-holder-container');
        allDiceHolders.forEach(holder => {
            const holderColor = holder.id.replace('-dice-holder', ''); // e.g., 'red-dice-holder' -> 'red'
            if (!playerColors.includes(holderColor)) { // Check against the new, ordered playerColors
                holder.style.display = 'none'; // Hide dice holder for inactive colors
            } else {
                holder.style.display = 'flex'; // Ensure it's visible if it's an active player
            }
        });

        console.log(`Game initialized with players in turn order: ${playerColors.join(', ')}`);
        console.log(`🎯 Initial turn: ${playerColors[currentPlayerIndex]}`);
        
        updateDiceAvailability(); // Set initial dice state
        updateTurnIndicator(); // Set initial turn indicator
    }

    /**
     * Updates the visual and interactive state of all dice iframes.
     * Only active players' dice are managed; others are hidden.
     */
    function updateDiceAvailability() {
        console.log(`🎲 updateDiceAvailability called:`, {
            currentPlayerIndex,
            currentPlayerColor: playerColors[currentPlayerIndex],
            canRollDice,
            canMovePiece,
            hasMovedPieceThisTurn
        });

        diceIframes.forEach(iframe => {
            const playerColor = iframe.dataset.playerColor;
            const holder = iframe.parentElement;

            // Only process for active player colors, others should remain hidden
            if (!playerColors.includes(playerColor)) {
                holder.style.display = 'none';
                return;
            }

            const isCurrentPlayerDice = (playerColor === playerColors[currentPlayerIndex]);

            console.log(`🎲 Processing dice for ${playerColor}:`, {
                isCurrentPlayerDice,
                canRollDice,
                canMovePiece,
                hasMovedPieceThisTurn
            });

            if (isCurrentPlayerDice && canRollDice) {
                // STATE: Current player, ready to roll. Enable the dice.
                holder.style.pointerEvents = 'auto';
                holder.style.opacity = '1';
                if (iframe.contentWindow && iframe.contentWindow.setDiceEnabled) {
                    iframe.contentWindow.setDiceEnabled(true);
                }
                console.log(`${playerColor.toUpperCase()}'s dice is ENABLED.`);

            } else if (isCurrentPlayerDice && canMovePiece) {
                // STATE: Current player, just rolled, waiting for piece move. Keep dice visible but not clickable.
                holder.style.pointerEvents = 'none';
                holder.style.opacity = '1'; // Keep holder visible
                if (iframe.contentWindow && iframe.contentWindow.setDiceEnabled) {
                    // Disable clicks but pass 'true' to keep the dice at full opacity.
                    iframe.contentWindow.setDiceEnabled(false, true);
                }
                console.log(`${playerColor.toUpperCase()}'s dice is VISIBLE BUT DISABLED.`);

            } else {
                // STATE: Not this player's turn, or turn is over. Disable and dim the dice.
                holder.style.pointerEvents = 'none';
                holder.style.opacity = '0.5';
                if (iframe.contentWindow && iframe.contentWindow.setDiceEnabled) {
                    iframe.contentWindow.setDiceEnabled(false);
                }
                console.log(`${playerColor.toUpperCase()}'s dice is DISABLED AND DIMMED.`);
            }
        });
    }

    /**
     * Switches to the next player's turn in the active player sequence.
     */
    function switchTurn() {
        console.log(`🔄 Switching turn from ${playerColors[currentPlayerIndex]} to next player`);
        
        currentPlayerIndex = (currentPlayerIndex + 1) % playerColors.length;
        canRollDice = true; // Allow the new player to roll
        canMovePiece = false; // Reset piece movement flag
        hasMovedPieceThisTurn = false; // Reset for the new turn
        lastRolledNumber = 0; // Reset the last rolled number

        console.log(`--- It's now ${playerColors[currentPlayerIndex].toUpperCase()}'s turn ---`);
        console.log(`🔄 Turn state reset:`, {
            currentPlayerIndex,
            currentPlayerColor: playerColors[currentPlayerIndex],
            canRollDice,
            canMovePiece,
            hasMovedPieceThisTurn,
            lastRolledNumber
        });
        
        updateDiceAvailability();
        
        // Clear any leftover highlights from the previous turn in pieceMovement.js
        if (window.pieceMovement && typeof window.pieceMovement.clearHighlights === 'function') {
            window.pieceMovement.clearHighlights();
        }
        
        // Update turn indicator if it exists
        updateTurnIndicator();
    }
    
    /**
     * Updates the visual turn indicator on the UI
     */
    function updateTurnIndicator() {
        const currentPlayerColor = playerColors[currentPlayerIndex];
        
        console.log(`🎯 Turn indicator updated for ${currentPlayerColor}`);
    }

    /**
     * Receives the dice roll event from boardSetup.js (which got it from the iframe).
     * This is the main entry point for a dice roll into the game logic.
     * @param {number} rolledNumber - The number rolled on the dice.
     * @param {string} playerColor - The color of the player who rolled the dice.
     */
    function receiveDiceRoll(rolledNumber, playerColor) {
        console.log(`🎲 DEBUG: receiveDiceRoll called with number: ${rolledNumber}, player: ${playerColor}`);
        console.log(`🎲 DEBUG: Rolled number type: ${typeof rolledNumber}, value: ${rolledNumber}`);
        console.log(`🎲 DEBUG: Current player: ${playerColors[currentPlayerIndex]}, canRollDice: ${canRollDice}`);
        console.log(`🎲 DEBUG: Current game state:`, {
            currentPlayerIndex,
            currentPlayerColor: playerColors[currentPlayerIndex],
            canRollDice,
            canMovePiece,
            hasMovedPieceThisTurn,
            lastRolledNumber
        });
        
        // Basic check: Only process the roll if it's the current player's turn
        if (playerColor !== playerColors[currentPlayerIndex]) {
            console.warn(`Roll ignored: Attempted roll by ${playerColor}, but it's ${playerColors[currentPlayerIndex]}'s turn.`);
            return;
        }
        // Also check if they are allowed to roll (already handled by dice.html internal disabling)
        if (!canRollDice) {
            console.warn(`Roll ignored: ${playerColor} already rolled this turn.`);
            return;
        }

        // Validate rolled number
        if (typeof rolledNumber !== 'number' || rolledNumber < 1 || rolledNumber > 6) {
            console.error(`Invalid dice roll: ${rolledNumber}. Must be a number between 1 and 6.`);
            return;
        }

        lastRolledNumber = rolledNumber;
        canRollDice = false; // Prevent rolling again in the same turn
        canMovePiece = true; // Allow piece movement now

        console.log(`${playerColor.toUpperCase()} rolled: ${rolledNumber}`);
        console.log(`🎲 Updated game state:`, {
            lastRolledNumber,
            canRollDice,
            canMovePiece
        });

        // Update dice state to be visible but disabled
        updateDiceAvailability();

        // Call the piece movement logic's entry point
        if (window.pieceMovement && typeof window.pieceMovement.processDiceRoll === 'function') {
            window.pieceMovement.processDiceRoll(rolledNumber, playerColor);
        } else {
            console.error("window.pieceMovement.processDiceRoll function not found. Make sure pieceMovement.js is loaded and defines it.");
        }
    }

    /**
     * This function will be called by `pieceMovement.js`
     * when a piece has successfully moved.
     * @param {Object} options - Contains extra turn reasons (e.g., { extraTurns: ['capture', 'home'] }).
     */
    function notifyPieceMoved(options = {}) {
        const { extraTurns = [] } = options;
        hasMovedPieceThisTurn = true;
        canMovePiece = false; // No more piece moves after one successful move
        console.log("🎯 Piece successfully moved. Checking for next turn conditions...");
        console.log("🎯 Extra turns detected:", extraTurns);
        console.log("🎯 Last rolled number:", lastRolledNumber);
        console.log("🎯 Current state before decision:", {
            canRollDice,
            canMovePiece,
            hasMovedPieceThisTurn,
            currentPlayerIndex,
            currentPlayerColor: playerColors[currentPlayerIndex]
        });

        // Rule: If a 6 was rolled, a capture occurred, or a piece reached home, the player gets another turn.
        const shouldGetExtraTurn = lastRolledNumber === 6 || extraTurns.includes('capture') || extraTurns.includes('home');
        
        console.log("🎯 Extra turn decision:", {
            shouldGetExtraTurn,
            rolledSix: lastRolledNumber === 6,
            hasCapture: extraTurns.includes('capture'),
            reachedHome: extraTurns.includes('home')
        });
        
        if (shouldGetExtraTurn) {
            const reasons = [];
            if (lastRolledNumber === 6) reasons.push("rolled 6");
            if (extraTurns.includes('capture')) reasons.push("captured a piece");
            if (extraTurns.includes('home')) reasons.push("piece reached home");
            
            console.log(`🎯 Player gets another turn (${reasons.join(', ')}).`);
            canRollDice = true; // Allow current player to roll again
            console.log("🎯 Setting canRollDice = true and calling updateDiceAvailability()");
            updateDiceAvailability(); // Re-enable their dice
        } else {
            console.log("🎯 No extra turn conditions met. Switching to next player.");
            // If no extra turn conditions met, switch to the next player
            switchTurn();
        }
    }

    /**
     * This function will be called by `pieceMovement.js`
     * if no eligible moves are found for the current dice roll.
     */
    function notifyNoEligibleMoves() {
        console.log("🎯 No eligible moves found for the rolled number.");
        console.log("🎯 Last rolled number:", lastRolledNumber);
        console.log("🎯 Current state before decision:", {
            canRollDice,
            canMovePiece,
            hasMovedPieceThisTurn,
            currentPlayerIndex,
            currentPlayerColor: playerColors[currentPlayerIndex]
        });
        
        canMovePiece = false; // The chance to move is over
        hasMovedPieceThisTurn = false; // No piece was moved
        
        // Even if no moves, if it was a 6, the player gets another roll (standard Ludo rule)
        if (lastRolledNumber === 6) {
            console.log("🎯 Rolled a 6, but no moves. Still gets another turn.");
            canRollDice = true;
            console.log("🎯 Setting canRollDice = true and calling updateDiceAvailability()");
            updateDiceAvailability(); // Re-enable current player's dice
        } else {
            console.log("🎯 No eligible moves and didn't roll 6. Switching turn.");
            switchTurn();
        }
    }

    // Expose public functions/properties of the game manager
    return {
        initializeGame: initializeGame, // New function to expose for initial setup
        receiveDiceRoll: receiveDiceRoll,
        notifyPieceMoved: notifyPieceMoved,
        notifyNoEligibleMoves: notifyNoEligibleMoves
    };
})();
