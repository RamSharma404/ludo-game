// onlineGameManager.js - Enhanced game manager for online multiplayer

window.onlineGameManager = (() => {
    let apiClient = null;
    let gameState = null;
    let currentPlayerId = null;
    let isGameActive = false;
    let isRollingDice = false; // Prevent multiple dice rolls
    let isMovingPiece = false; // Prevent dice rolling during piece movement
    let pendingDiceRoll = null; // Store dice roll info until animation completes

    // Initialize online game manager
    function initialize(client, initialGameState, playerId) {
        console.log('Initializing online game manager with:', {
            playerId,
            gameState: initialGameState
        });

        try {
            apiClient = client;
            gameState = initialGameState;
            currentPlayerId = playerId;
            isGameActive = true;

            // Set up event listeners for game events
            setupEventListeners();

            // Initialize the game UI
            updateGameUI();
            
            // Fix any yard piece positions after initialization
            if (typeof window.fixYardPiecePositions === 'function') {
                window.fixYardPiecePositions();
            }
            
            console.log('Online game manager initialized successfully');
        } catch (error) {
            console.error('Failed to initialize game manager:', error);
            throw error; // Re-throw to be handled by caller
        }
    }

    function setupEventListeners() {
        if (!apiClient) return;

        // Clear any existing event listeners
        apiClient.eventHandlers.clear();

        // Handle game state updates
        apiClient.on('gameStateUpdated', (data) => {
            console.log('Game state updated:', data);
            if (data.gameState) {
                gameState = data.gameState;
                updateGameUI();
            }
        });

        apiClient.on('diceRolled', (data) => {
            console.log('DICE ROLLED EVENT RECEIVED', data, window.location.href);
            
            // Reset the rolling flag since the server has processed the roll
            isRollingDice = false;
            
            // --- Animate ONLY the dice of the player who rolled ---
            let playerColor = null;
            
            // Try to get player color from current game state
            const playerWhoRolled = gameState?.players?.find(p => p.id === data.playerId);
            if (playerWhoRolled) {
                playerColor = playerWhoRolled.color;
                console.log(`🎲 Player ${playerWhoRolled.name} (${playerColor}) rolled ${data.rolledNumber}`);
            } else {
                // Fallback: try to get player color from the game state in the data
                const dataGameState = data.gameState;
                if (dataGameState?.players) {
                    const dataPlayer = dataGameState.players.find(p => p.id === data.playerId);
                    if (dataPlayer) {
                        playerColor = dataPlayer.color;
                        console.log(`🎲 Player ${dataPlayer.name} (${playerColor}) rolled ${data.rolledNumber} (from data)`);
                    }
                }
            }
            
            if (!playerColor) {
                console.warn('🎲 Could not determine player color for dice animation:', data.playerId);
                return;
            }
            
            // Find the dice frame for the player who rolled
            const targetDiceFrame = Array.from(document.querySelectorAll('.dice-frame')).find(
                frame => frame.dataset.playerColor === playerColor
            );
            
            if (targetDiceFrame && targetDiceFrame.contentWindow && targetDiceFrame.contentWindow.showDiceNumber) {
                console.log(`🎲 Animating ${playerColor} dice with number ${data.rolledNumber}`);
                targetDiceFrame.contentWindow.showDiceNumber(data.rolledNumber);
            } else {
                console.warn(`🎲 [ALL CLIENTS] ${playerColor} dice frame not ready for animation.`, {
                    hasContentWindow: !!targetDiceFrame?.contentWindow,
                    hasShowDiceNumber: !!targetDiceFrame?.contentWindow?.showDiceNumber
                });
            }
            
            // Debug: Log all dice frames to verify only one is being animated
            const allDiceFrames = Array.from(document.querySelectorAll('.dice-frame'));
            console.log(`🎲 All dice frames on this client:`, allDiceFrames.map(f => ({
                color: f.dataset.playerColor,
                isTarget: f.dataset.playerColor === playerColor
            })));
            
            // Update game state immediately
            if (data.gameState) {
                console.log('🎲 Updating game state from dice roll:', {
                    canMovePiece: data.gameState.canMovePiece,
                    lastRolledNumber: data.gameState.lastRolledNumber,
                    currentPlayer: data.gameState.players.find(p => p.isCurrentPlayer)?.id
                });
                gameState = data.gameState;
                console.log('🎲 Game state updated, new state:', {
                    canMovePiece: gameState.canMovePiece,
                    lastRolledNumber: gameState.lastRolledNumber,
                    currentPlayer: gameState.players.find(p => p.isCurrentPlayer)?.id
                });
                updateGameUI();
            }
            
            // Wait for dice animation, then process piece highlighting (only for current player)
            setTimeout(() => {
                console.log('[ALL CLIENTS] Dice animation complete, processing piece highlighting');
                const currentPlayer = data.gameState.players.find(p => p.isCurrentPlayer);
                
                // Only process for the current player
                if (currentPlayer && currentPlayer.id === currentPlayerId) {
                    // Ensure game state is still valid for piece movement
                    console.log('[DEBUG] Checking game state before highlighting:', {
                        hasGameState: !!gameState,
                        canMovePiece: gameState ? gameState.canMovePiece : 'No game state',
                        lastRolledNumber: gameState ? gameState.lastRolledNumber : 'No game state',
                        currentPlayer: gameState ? gameState.players.find(p => p.isCurrentPlayer)?.id : 'No game state'
                    });
                    
                    if (gameState && gameState.canMovePiece && gameState.lastRolledNumber) {
                        // SERVER-DRIVEN: Highlight pieces based on server response
                        const eligiblePieces = data.eligiblePieces || [];
                        console.log('[DEBUG] Eligible pieces from server:', eligiblePieces);
                        if (eligiblePieces.length > 0) {
                            console.log('[DEBUG] Calling highlightServerEligiblePieces with:', eligiblePieces);
                            highlightServerEligiblePieces(eligiblePieces);
                        } else {
                            console.log('[DEBUG] No eligible pieces, calling notifyNoEligibleMoves');
                            notifyNoEligibleMoves();
                        }
                    } else {
                        console.log('[DEBUG] Game state no longer allows piece movement, skipping highlighting');
                    }
                }
            }, 1600);
            // Ensure dice UI is always updated after a roll
            updateDiceStates();
        });

        apiClient.on('pieceMoved', (data) => {
            console.log('🎯 Piece moved event from server:', data);
            
            if (data.gameState) {
                // CRITICAL: Preserve the last rolled number for animation
                const previousRolledNumber = gameState?.lastRolledNumber;
                const previousGameState = gameState;
                gameState = data.gameState;
                
                // If the server didn't send the rolled number, preserve it from before
                if (!gameState.lastRolledNumber && previousRolledNumber) {
                    gameState.lastRolledNumber = previousRolledNumber;
                    console.log('🎲 Preserved rolled number for animation:', previousRolledNumber);
                }
                
                // Clear any existing piece highlights since the move is complete
                if (window.pieceMovement && typeof window.pieceMovement.clearHighlights === 'function') {
                    window.pieceMovement.clearHighlights();
                }
                
                // Check for extra turn conditions
                const hasExtraTurn = gameState.canRollDice && (
                    previousRolledNumber === 6 || 
                    (data.moveResult && (data.moveResult.captureOccurred || data.moveResult.reachedHome))
                );
                
                if (hasExtraTurn) {
                    console.log('🎯 Extra turn detected! Player can roll again.');
                    console.log('🎯 Extra turn reasons:', {
                        rolledSix: previousRolledNumber === 6,
                        captured: data.moveResult?.captureOccurred,
                        reachedHome: data.moveResult?.reachedHome,
                        canRollDice: gameState.canRollDice
                    });
                }
                
                // First, update game UI to sync piece positions
                updateGameUI();
                
                // Force update dice states after piece move (important for extra turns)
                setTimeout(() => {
                    console.log('🎲 Force updating dice states after piece move');
                    updateDiceStates();
                }, 500);
                
                // Then, after a short delay to ensure piece movement is complete, check for captures
                setTimeout(() => {
                    if (data.moveResult && data.moveResult.captureOccurred) {
                        console.log('🎯 Capture detected! Animating captured pieces...');
                        handleOnlineCaptureAnimation(data.moveResult, previousGameState);
                    }
                }, 2000); // Wait 2 seconds for piece movement to complete
            }
        });

        apiClient.on('turnChanged', (data) => {
            console.log('Turn changed event:', data);
            if (data.gameState) {
                console.log('🎲 Turn changed, updating game state:', {
                    canRollDice: data.gameState.canRollDice,
                    currentPlayer: data.gameState.players.find(p => p.isCurrentPlayer)?.color,
                    isMyTurn: data.gameState.players.find(p => p.isCurrentPlayer)?.id === currentPlayerId
                });
                gameState = data.gameState;
                updateGameUI();
                
                // Force update dice states after turn change
                setTimeout(() => {
                    console.log('🎲 Force updating dice states after turn change');
                    updateDiceStates();
                }, 200);
            }
        });

        apiClient.on('error', (error) => {
            console.error('Game error:', error);
            isRollingDice = false; // Reset rolling flag on error
        });

        // NOTE: Dice communication is now handled in ludo-online.html
        // This avoids conflicts between multiple message listeners
        
        // Debug function to check dice state
        window.debugDiceState = () => {
            console.log('🎲 DEBUG: Current dice state check');
            console.log('🎲 Game state:', {
                canRollDice: gameState?.canRollDice,
                canMovePiece: gameState?.canMovePiece,
                gamePhase: gameState?.gamePhase,
                currentPlayer: gameState?.players.find(p => p.isCurrentPlayer)?.color,
                currentPlayerId: gameState?.players.find(p => p.isCurrentPlayer)?.id,
                myPlayerId: currentPlayerId,
                isMyTurn: gameState?.players.find(p => p.isCurrentPlayer)?.id === currentPlayerId,
                isRollingDice,
                isMovingPiece
            });
            
            const diceHolders = document.querySelectorAll('.dice-holder-container');
            diceHolders.forEach(holder => {
                const diceFrame = holder.querySelector('.dice-frame');
                const playerColor = diceFrame?.dataset?.playerColor;
                console.log(`🎲 Dice frame for ${playerColor}:`, {
                    hasContentWindow: !!diceFrame?.contentWindow,
                    hasSetDiceEnabled: !!diceFrame?.contentWindow?.setDiceEnabled,
                    isCurrentPlayer: gameState?.players.find(p => p.color === playerColor)?.isCurrentPlayer
                });
            });
            
            updateDiceStates();
        };
    }

    function updateDiceStates() {
        if (!gameState) {
            console.warn('No game state available for updating dice');
            return;
        }

        try {
            const currentPlayer = gameState.players.find(p => p.isCurrentPlayer);
            if (!currentPlayer) {
                console.warn('No current player found in game state');
                return;
            }

            console.log('Updating dice states:', {
                currentPlayerId,
                currentPlayerColor: currentPlayer.color,
                canRollDice: gameState.canRollDice,
                canMovePiece: gameState.canMovePiece,
                gamePhase: gameState.gamePhase,
                isMyTurn: currentPlayer.id === currentPlayerId,
                isRollingDice,
                isMovingPiece
            });

            const diceHolders = document.querySelectorAll('.dice-holder-container');
            diceHolders.forEach(holder => {
                const diceFrame = holder.querySelector('.dice-frame');
                if (!diceFrame) {
                    console.warn('No dice frame found in holder:', holder);
                    return;
                }

                const playerColor = diceFrame.dataset.playerColor;
                const player = gameState.players.find(p => p.color === playerColor);
                
                if (player) {
                    const isCurrentPlayer = player.isCurrentPlayer;
                    const canRoll = isCurrentPlayer && 
                                  player.id === currentPlayerId && 
                                  gameState.canRollDice &&
                                  !gameState.canMovePiece; // Use server state instead of local flags

                    // Force enable dice if it's the current player's turn and they can roll
                    // This is a safety measure to ensure dice works from the start
                    const shouldForceEnable = isCurrentPlayer && 
                                            player.id === currentPlayerId && 
                                            gameState.canRollDice;

                    console.log(`🎲 Dice state for ${playerColor}:`, {
                        isCurrentPlayer,
                        canRoll,
                        playerId: player.id,
                        currentPlayerId,
                        gameStateCanRollDice: gameState.canRollDice,
                        gameStateCanMovePiece: gameState.canMovePiece,
                        gamePhase: gameState.gamePhase
                    });

                    // Make sure the dice holder is visible
                    holder.style.display = 'flex';
                    holder.style.opacity = isCurrentPlayer ? '1' : '0.5';
                    holder.style.pointerEvents = canRoll ? 'auto' : 'none';
                    
                    // Enable pointer events on the dice frame only for the current player
                    diceFrame.style.pointerEvents = canRoll ? 'auto' : 'none';
                    
                    // Set z-index to ensure only the active dice is on top
                    if (canRoll) {
                        holder.style.zIndex = '200'; // Active dice gets highest z-index
                        holder.classList.add('active'); // Add visual indicator
                    } else {
                        // Reset to default z-index based on color
                        const defaultZIndex = {
                            'red': '101',
                            'green': '102', 
                            'yellow': '103',
                            'blue': '104'
                        };
                        holder.style.zIndex = defaultZIndex[playerColor] || '100';
                        holder.classList.remove('active'); // Remove visual indicator
                    }
                    
                    // Ensure the dice iframe is loaded before trying to access its window
                    if (diceFrame.contentWindow) {
                        try {
                            console.log(`🎲 Setting dice enabled=${canRoll} for ${playerColor} (current player: ${isCurrentPlayer})`);
                            diceFrame.contentWindow.setDiceEnabled(canRoll, isCurrentPlayer);
                            
                            // Force enable for current player if they can roll (debugging)
                            if (canRoll) {
                                console.log(`🎲 FORCE ENABLING dice for ${playerColor} - this should be clickable!`);
                                // Additional debugging for red dice specifically
                                if (playerColor === 'red') {
                                    console.log(`🎲 RED DICE DEBUG:`, {
                                        canRoll,
                                        isCurrentPlayer,
                                        playerId: player.id,
                                        currentPlayerId,
                                        gameStateCanRollDice: gameState.canRollDice,
                                        isRollingDice,
                                        isMovingPiece,
                                        diceFrameReady: !!diceFrame.contentWindow.setDiceEnabled
                                    });
                                }
                            }
                            
                            // Safety check: if dice should be enabled but isn't, force it
                            if (shouldForceEnable && !canRoll) {
                                console.log(`🎲 SAFETY: Forcing dice enabled for ${playerColor} even though canRoll=${canRoll}`);
                                setTimeout(() => {
                                    try {
                                        diceFrame.contentWindow.setDiceEnabled(true, true);
                                        console.log(`🎲 SAFETY: Successfully forced dice enabled for ${playerColor}`);
                                    } catch (e) {
                                        console.error(`🎲 SAFETY: Failed to force enable dice for ${playerColor}:`, e);
                                    }
                                }, 100);
                            }
                        } catch (e) {
                            console.warn(`Failed to set dice state for ${playerColor}:`, e);
                            // Try again after a short delay
                            setTimeout(() => {
                                try {
                                    console.log(`Retrying to set dice enabled=${canRoll} for ${playerColor}`);
                                    diceFrame.contentWindow.setDiceEnabled(canRoll, isCurrentPlayer);
                                } catch (retryError) {
                                    console.error(`Failed to set dice state after retry for ${playerColor}:`, retryError);
                                }
                            }, 100);
                        }
                    } else {
                        console.warn(`Dice frame window not available for ${playerColor}`);
                        // Try to reload the iframe if it's not responding
                        if (canRoll && playerColor === 'red') {
                            console.log(`🎲 RED DICE: Attempting to reload iframe for ${playerColor}`);
                            const currentSrc = diceFrame.src;
                            diceFrame.src = currentSrc;
                            setTimeout(() => {
                                if (diceFrame.contentWindow) {
                                    try {
                                        diceFrame.contentWindow.setDiceEnabled(canRoll, isCurrentPlayer);
                                        console.log(`🎲 RED DICE: Successfully enabled after reload`);
                                    } catch (e) {
                                        console.error(`🎲 RED DICE: Failed to enable after reload:`, e);
                                    }
                                }
                            }, 1000);
                        }
                    }
                } else {
                    console.log(`Hiding dice for inactive color: ${playerColor}`);
                    holder.style.display = 'none';
                }
            });
        } catch (error) {
            console.error('Error updating dice states:', error);
        }
    }

    function updateGameUI() {
        if (!gameState) return;

        console.log('🎮 Updating game UI with state:', {
            currentPlayer: gameState.players.find(p => p.isCurrentPlayer)?.name,
            canRollDice: gameState.canRollDice,
            canMovePiece: gameState.canMovePiece,
            lastRolledNumber: gameState.lastRolledNumber,
            hasMovedPiece: gameState.hasMovedPiece
        });

        try {
            // Update dice states
            updateDiceStates();

            // Update turn indicator with CORRECT dice number display
            const turnIndicator = document.getElementById('current-turn-indicator');
            if (turnIndicator) {
                const currentPlayer = gameState.players.find(p => p.isCurrentPlayer);
                if (currentPlayer) {
                    const isMyTurn = currentPlayer.id === currentPlayerId;
                    
                    if (gameState.canRollDice && !gameState.hasMovedPiece) {
                        // Player needs to roll dice
                        turnIndicator.textContent = isMyTurn ? 
                            `Your turn - Roll dice` : 
                            `${currentPlayer.name}'s turn - Rolling dice`;
                    } else if (gameState.canMovePiece && gameState.lastRolledNumber) {
                        // Player has rolled and needs to move a piece
                        turnIndicator.textContent = isMyTurn ? 
                            `Your turn - Move a piece (rolled ${gameState.lastRolledNumber})` : 
                            `${currentPlayer.name}'s turn - Moving piece (rolled ${gameState.lastRolledNumber})`;
                    } else if (gameState.lastRolledNumber && gameState.hasMovedPiece) {
                        // Player has moved, showing what they rolled
                        turnIndicator.textContent = isMyTurn ? 
                            `Your turn - Rolled ${gameState.lastRolledNumber}` : 
                            `${currentPlayer.name}'s turn - Rolled ${gameState.lastRolledNumber}`;
                    } else {
                        // Default state
                        turnIndicator.textContent = isMyTurn ? 
                            `Your turn (${currentPlayer.color})` : 
                            `${currentPlayer.name}'s turn (${currentPlayer.color})`;
                    }
                    turnIndicator.className = `turn-indicator ${isMyTurn ? 'my-turn' : 'other-turn'}`;
                }
            }

            // Highlight eligible pieces ONLY if it's my turn and I can move pieces
            const currentPlayer = gameState.players.find(p => p.isCurrentPlayer);
            if (currentPlayer && currentPlayer.id === currentPlayerId && gameState.canMovePiece) {
                // Don't process dice roll here - it should only be done after dice animation
                console.log('🎯 UI Update: Player can move pieces, but dice processing handled separately');
            }

            // CRITICAL: Always sync piece positions (this will handle animations)
            console.log('🔄 Calling syncPiecePositions with lastRolledNumber:', gameState.lastRolledNumber);
            if (window.pieceMovement && typeof window.pieceMovement.syncPiecePositions === 'function') {
                window.pieceMovement.syncPiecePositions(gameState);
            } else {
                console.error('❌ pieceMovement.syncPiecePositions not available!');
            }
        } catch (error) {
            console.error('Error updating game UI:', error);
        }
    }

    function canCurrentPlayerRoll() {
        if (!gameState || !currentPlayerId) return false;
        
        const currentPlayer = gameState.players.find(p => p.isCurrentPlayer);
        if (!currentPlayer || currentPlayer.id !== currentPlayerId) return false;
        
        // Use server's game state flags to prevent rolling during any player's turn actions
        // canRollDice = false means someone is currently rolling or moving
        // canMovePiece = true means someone is in the middle of moving a piece
        if (!gameState.canRollDice || gameState.canMovePiece) {
            console.log('🎲 Cannot roll dice - server state prevents it:', {
                canRollDice: gameState.canRollDice,
                canMovePiece: gameState.canMovePiece,
                gamePhase: gameState.gamePhase
            });
            return false;
        }
        
        return true;
    }

    async function rollDice(rolledNumberFromClient) {
        console.log('🎲 rollDice called for player:', currentPlayerId, 'with number:', rolledNumberFromClient);
        console.log('🎲 Current game state:', {
            canRollDice: gameState?.canRollDice,
            canMovePiece: gameState?.canMovePiece,
            gamePhase: gameState?.gamePhase,
            currentPlayer: gameState?.players.find(p => p.isCurrentPlayer)?.id,
            isMyTurn: gameState?.players.find(p => p.isCurrentPlayer)?.id === currentPlayerId
        });
        
        if (!canCurrentPlayerRoll()) {
            console.log('Cannot roll dice now - blocked by server state:', {
                noGameState: !gameState,
                noCurrentPlayerId: !currentPlayerId,
                notMyTurn: gameState?.players.find(p => p.isCurrentPlayer)?.id !== currentPlayerId,
                cannotRollDice: !gameState?.canRollDice,
                canMovePiece: gameState?.canMovePiece
            });
            return;
        }

        // Set local flag to prevent multiple clicks from this client
        isRollingDice = true;
        console.log('🎲 Setting local isRollingDice = true to prevent multiple clicks');

        try {
            console.log('Rolling dice for player:', currentPlayerId, 'with number:', rolledNumberFromClient);
            const response = await apiClient.rollDice(rolledNumberFromClient);
            if (!response.success) {
                console.error('Failed to roll dice:', response.message);
                isRollingDice = false;
                return;
            }
            
            // Server will emit diceRolled event which will update the game state
            // The isRollingDice flag will be reset when we receive the event
        } catch (error) {
            console.error('Error rolling dice:', error);
            isRollingDice = false;
        }
    }

    // Removed rollDiceWithNumber - using correct online flow now

    async function movePiece(pieceId) {
        console.log('Attempting to move piece:', pieceId);
        console.log('Current game state:', {
            currentPlayerId: currentPlayerId,
            gameState: gameState ? {
                canMovePiece: gameState.canMovePiece,
                canRollDice: gameState.canRollDice,
                gamePhase: gameState.gamePhase,
                lastRolledNumber: gameState.lastRolledNumber,
                currentPlayer: gameState.players.find(p => p.isCurrentPlayer)?.id
            } : 'No game state'
        });
        
        const currentPlayer = gameState.players.find(p => p.isCurrentPlayer);
        console.log('🎯 movePiece validation:', {
            hasCurrentPlayer: !!currentPlayer,
            currentPlayerId: currentPlayer ? currentPlayer.id : 'No current player',
            myPlayerId: currentPlayerId,
            isMyTurn: currentPlayer ? currentPlayer.id === currentPlayerId : false,
            canMovePiece: gameState ? gameState.canMovePiece : false
        });
        
        if (!currentPlayer || currentPlayer.id !== currentPlayerId || !gameState.canMovePiece) {
            console.log('Cannot move piece now', {
                hasCurrentPlayer: !!currentPlayer,
                isMyTurn: currentPlayer ? currentPlayer.id === currentPlayerId : false,
                canMovePiece: gameState ? gameState.canMovePiece : false
            });
            return;
        }

        // Set local flag to prevent multiple clicks from this client
        isMovingPiece = true;
        console.log('🎯 Piece movement started - setting local isMovingPiece = true');

        try {
            const response = await apiClient.movePiece(pieceId);
            if (!response.success) {
                console.error('Failed to move piece:', response.message);
                isMovingPiece = false; // Reset flag on error
            }
            // Note: isMovingPiece will be reset when we receive the pieceMoved event
        } catch (error) {
            console.error('Error moving piece:', error);
            isMovingPiece = false; // Reset flag on error
        }
    }

    function handleGameStateUpdate(newState) {
        console.log('🎲 Game state update received:', {
            canRollDice: newState.canRollDice,
            currentPlayer: newState.players.find(p => p.isCurrentPlayer)?.color,
            isMyTurn: newState.players.find(p => p.isCurrentPlayer)?.id === currentPlayerId
        });
        gameState = newState;
        updateGameUI();
        
        // Force update dice states after game state change
        setTimeout(() => {
            console.log('🎲 Force updating dice states after game state update');
            updateDiceStates();
        }, 100);
    }

    /**
     * Called when dice animation completes - now process the game logic
     */
    function onDiceAnimationComplete(animatedNumber) {
        console.log('🎲 Dice animation completed, processing game logic...');
        
        if (!pendingDiceRoll) {
            console.log('No pending dice roll to process');
            return;
        }
        
        const { number: serverRolledNumber, currentPlayer, canMovePiece } = pendingDiceRoll;
        
        // Verify the animation showed the correct number
        if (animatedNumber !== serverRolledNumber) {
            console.warn(`Animation number ${animatedNumber} doesn't match server number ${serverRolledNumber}`);
        }
        
        console.log(`🎯 Now processing dice roll ${serverRolledNumber} after animation completion`);
        
        // NOW process piece movement since animation is complete
        if (currentPlayer.id === currentPlayerId && canMovePiece) {
            console.log(`🎯 Processing dice roll ${serverRolledNumber} for my turn`);
            
            // SERVER-DRIVEN: Don't call processDiceRoll here since we're using server-driven piece highlighting
            // The server already sent us the eligible pieces in the diceRolled event
            console.log(`🎯 Server-driven mode: Piece highlighting already handled in diceRolled event`);
            
            // Check if there's a single eligible piece that should auto-move
            setTimeout(() => {
                if (window.singleEligiblePiece && window.singleEligiblePieceRoll === serverRolledNumber) {
                    console.log('🎯 Auto-moving single eligible piece:', window.singleEligiblePiece.id);
                    
                    // Clear the highlight and auto-click the piece
                    window.singleEligiblePiece.domElement.click();
                    
                    // Clear the stored single piece
                    window.singleEligiblePiece = null;
                    window.singleEligiblePieceRoll = null;
                }
            }, 100); // Small delay to ensure highlighting is done
            
        } else if (currentPlayer.id !== currentPlayerId) {
            console.log(`🎯 Other player ${currentPlayer.name} rolled ${serverRolledNumber}`);
        }
        
        // Clear the pending dice roll
        pendingDiceRoll = null;
        
        // Final UI update after processing
        updateGameUI();
    }

    /**
     * SERVER-DRIVEN: Highlight pieces based on server response
     * @param {Array} eligiblePieces - Array of piece IDs from server
     */
    function highlightServerEligiblePieces(eligiblePieces) {
        console.log('🎯 Highlighting server-eligible pieces:', eligiblePieces);
        console.log('🎯 Current game state when highlighting:', {
            canMovePiece: gameState ? gameState.canMovePiece : 'No game state',
            lastRolledNumber: gameState ? gameState.lastRolledNumber : 'No game state',
            currentPlayer: gameState ? gameState.players.find(p => p.isCurrentPlayer)?.id : 'No game state'
        });
        
        // Clear existing highlights
        if (window.pieceMovement && typeof window.pieceMovement.clearHighlights === 'function') {
            window.pieceMovement.clearHighlights();
        }
        
        // Get all pieces as a flat array
        const allPieces = window.playerPieces.reduce((acc, curr) => acc.concat(curr || []), []);
        console.log('🎯 All local pieces:', allPieces.map(p => ({ id: p.id, color: p.color, hasDomElement: !!p.domElement })));
        
        // Find local pieces that match server-eligible pieces
        const localEligiblePieces = [];
        eligiblePieces.forEach(serverPiece => {
            const localPiece = allPieces.find(p => p.id === serverPiece.id);
            if (localPiece && localPiece.domElement) {
                localEligiblePieces.push(localPiece);
                console.log(`🎯 Found local piece: ${localPiece.id} (${localPiece.color})`);
            } else {
                console.warn(`🎯 Server-eligible piece not found locally: ${serverPiece.id}`);
            }
        });
        
        console.log(`🎯 Found ${localEligiblePieces.length} local pieces matching server-eligible pieces`);
        
        // Auto-move if only one eligible piece (like offline mode)
        if (localEligiblePieces.length === 1) {
            const singlePiece = localEligiblePieces[0];
            console.log(`🎯 Single eligible piece: ${singlePiece.id} - auto-moving`);
            
            // Auto-move the piece
            movePiece(singlePiece.id);
            return;
        }
        
        // Multiple eligible pieces - highlight them for selection
        if (localEligiblePieces.length > 1) {
            console.log(`🎯 Multiple eligible pieces (${localEligiblePieces.length}) - highlighting for selection`);
            localEligiblePieces.forEach(piece => {
                console.log(`🎯 Highlighting piece: ${piece.id}`);
                piece.domElement.classList.add('highlight-eligible');
                piece.domElement.style.cursor = 'pointer';
                piece.domElement.onclick = () => {
                    console.log(`🎯 Server-eligible piece clicked: ${piece.id}`);
                    console.log(`🎯 Game state when piece clicked:`, {
                        canMovePiece: gameState ? gameState.canMovePiece : 'No game state',
                        lastRolledNumber: gameState ? gameState.lastRolledNumber : 'No game state',
                        currentPlayer: gameState ? gameState.players.find(p => p.isCurrentPlayer)?.id : 'No game state',
                        currentPlayerId: currentPlayerId
                    });
                    console.log(`🎯 About to call movePiece(${piece.id})`);
                    movePiece(piece.id);
                };
            });
        } else {
            console.log('🎯 No eligible pieces found locally');
        }
        
        console.log(`🎯 Processed ${localEligiblePieces.length} server-eligible pieces`);
    }

    /**
     * SERVER-DRIVEN: Main entry point for dice roll processing
     * Called after dice animation completes
     */
    function receiveDiceRoll(rolledNumber, playerColor) {
        console.log(`🎯 receiveDiceRoll: ${rolledNumber} for ${playerColor}`);
        
        const currentPlayer = gameState.players.find(p => p.isCurrentPlayer);
        
        // Validation checks like offline
        if (!currentPlayer || currentPlayer.color !== playerColor) {
            console.warn(`Roll ignored: ${playerColor} is not current player`);
            return;
        }
        
        if (!gameState.canRollDice) {
            console.warn(`Roll ignored: ${playerColor} already rolled this turn`);
            return;
        }

        console.log(`${playerColor.toUpperCase()} rolled: ${rolledNumber}`);

        // DON'T modify gameState locally - let server handle it!
        // Just update UI with current state
        updateGameUI();

        // SERVER-DRIVEN: Don't call client-side piece movement logic
        // The server will send the eligible pieces in the diceRolled event
        console.log('🎯 Server-driven mode: Waiting for server to send eligible pieces');
    }

    /**
     * SERVER-DRIVEN: Called when a piece has successfully moved
     * Handles extra turns for 6s, captures, home reaches
     */
    function notifyPieceMoved(options = {}) {
        const { extraTurns = [] } = options;
        console.log("🎯 notifyPieceMoved: Piece successfully moved", { extraTurns });
        
        const rolledNumber = gameState.lastRolledNumber;
        
        // SERVER-DRIVEN: Log what should happen
        if (rolledNumber === 6 || extraTurns.includes('capture') || extraTurns.includes('home')) {
            const reasons = [];
            if (rolledNumber === 6) reasons.push("rolled 6");
            if (extraTurns.includes('capture')) reasons.push("captured a piece");
            if (extraTurns.includes('home')) reasons.push("piece reached home");
            
            console.log(`🎯 Player should get another turn (${reasons.join(', ')})`);
        } else {
            console.log("🎯 Turn should switch to next player");
        }
        
        // DON'T modify gameState locally - let server handle everything!
        // Server will send updated gameState with proper turn management
        updateGameUI();
    }

    /**
     * SERVER-DRIVEN: Called when no eligible moves found
     */
    function notifyNoEligibleMoves() {
        console.log("🎯 notifyNoEligibleMoves: No eligible moves found");
        
        const rolledNumber = gameState.lastRolledNumber;
        
        // SERVER-DRIVEN: Log what should happen
        if (rolledNumber === 6) {
            console.log("🎯 Rolled a 6 but no moves. Should still get another turn");
        } else {
            console.log("🎯 No eligible moves. Turn should switch to next player");
        }
        
        // DON'T modify gameState locally - let server handle everything!
        // Server will send updated gameState with proper turn management
        updateGameUI();
    }

    /**
     * ONLINE CAPTURE ANIMATION: Handle capture animations for online mode
     * @param {Object} moveResult - The move result from server containing capture info
     * @param {Object} previousGameState - The game state before the move
     */
    function handleOnlineCaptureAnimation(moveResult, previousGameState) {
        console.log('🎯 handleOnlineCaptureAnimation called:', moveResult);
        
        // Get all pieces as a flat array
        const allPieces = window.playerPieces.reduce((acc, curr) => acc.concat(curr || []), []);
        
        // Find pieces that were captured by comparing previous and current game states
        const capturedPieces = [];
        
        if (previousGameState && previousGameState.players) {
            console.log('🎯 Comparing previous and current game states for captures...');
            previousGameState.players.forEach(prevPlayer => {
                const currentPlayer = gameState.players.find(p => p.id === prevPlayer.id);
                if (currentPlayer) {
                    console.log(`🎯 Checking player ${prevPlayer.id} pieces...`);
                    prevPlayer.pieces.forEach(prevPiece => {
                        const currentPiece = currentPlayer.pieces.find(p => p.id === prevPiece.id);
                        console.log(`🎯 Piece ${prevPiece.id}: prev.inYard=${prevPiece.inYard}, curr.inYard=${currentPiece?.inYard}`);
                        if (currentPiece && !prevPiece.inYard && currentPiece.inYard) {
                            // This piece was captured (moved from board to yard by server)
                            const localPiece = allPieces.find(p => p.id === prevPiece.id);
                            if (localPiece) {
                                console.log(`🎯 Found captured piece: ${localPiece.id} (${localPiece.color})`);
                                console.log(`🎯 Previous position: ${prevPiece.position}, Previous path step: ${prevPiece.currentPathStep}`);
                                capturedPieces.push({
                                    piece: localPiece,
                                    previousPosition: prevPiece.position,
                                    previousPathStep: prevPiece.currentPathStep
                                });
                            }
                        }
                    });
                }
            });
        } else {
            console.warn('🎯 No previous game state available for capture detection');
        }
        
        console.log(`🎯 Total captured pieces to animate: ${capturedPieces.length}`);
        
        // Animate each captured piece back to yard
        capturedPieces.forEach(({ piece, previousPosition, previousPathStep }) => {
            console.log(`🎯 Animating captured piece ${piece.id} back to yard`);
            
            // Use the animatePieceToYard function from pieceCapture.js
            if (typeof animatePieceToYard === 'function') {
                // Get the yard position for this piece
                const yardPositions = window.ludoYardPositions[piece.color];
                const pieceIndex = parseInt(piece.id.split('-')[2]) - 1;
                const yardCoords = yardPositions[pieceIndex];
                const yardCellIndex = window.getIndex(yardCoords[0], yardCoords[1]);
                
                // Temporarily set the piece back to its previous position for animation
                piece.inYard = false;
                piece.currentPathStep = previousPathStep;
                if (previousPosition) {
                    piece.currentPos = window.getIndex(previousPosition[0], previousPosition[1]);
                }
                
                // Move the DOM element to the previous position
                if (piece.domElement) {
                    window.movePieceDOM(piece, piece.currentPos);
                }
                
                // Animate the piece back to yard
                animatePieceToYard(piece, yardCellIndex, () => {
                    console.log(`🎯 Capture animation completed for piece ${piece.id}`);
                    // Update the piece state to match the server
                    piece.inYard = true;
                    piece.currentPathStep = -1;
                    piece.currentPos = yardCellIndex;
                    
                    // Fix yard piece positions after animation
                    if (typeof window.fixYardPiecePositions === 'function') {
                        window.fixYardPiecePositions();
                    }
                });
            } else {
                console.warn('🎯 animatePieceToYard function not available, skipping capture animation');
                // Fallback: just update the piece state
                piece.inYard = true;
                piece.currentPathStep = -1;
            }
        });
    }

    // ===== END OFFLINE GAME FLOW =====

    // Public API
    return {
        initialize,
        isActive: () => !!gameState,
        handleGameStateUpdate,
        updateDiceStates,
        rollDice,

        movePiece,
        notifyNoEligibleMoves,
        notifyPieceMoved,  // Add this
        receiveDiceRoll,   // Add this
        getCurrentPlayer: () => gameState?.players?.find(p => p.isCurrentPlayer),
        getCurrentPlayerId: () => currentPlayerId,
        onDiceAnimationComplete,
        // DEBUG: Expose gameState for debugging
        get gameState() { return gameState; }
    };
})();