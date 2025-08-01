// These constants are declared ONCE and attached to the window object
window.totalUniversalSteps = 51;

window.pieceMovement = (() => {
    function checkPieceInitialization() {
        // Check if playerPieces exists and has the expected structure
        if (!window.playerPieces || !Array.isArray(window.playerPieces) || window.playerPieces.length === 0) {
            console.warn('⚠️ playerPieces not properly initialized:', {
                exists: !!window.playerPieces,
                isArray: Array.isArray(window.playerPieces),
                length: window.playerPieces ? window.playerPieces.length : 0
            });
            return false;
        }

        // For online mode, be more lenient with initialization timing
        const isOnlineMode = window.onlineGameManager && window.onlineGameManager.isActive();
        
        // Check if each color array has pieces with DOM elements
        const allPiecesHaveDomElements = window.playerPieces.every((colorPieces, colorIndex) => {
            if (!Array.isArray(colorPieces)) {
                console.warn(`⚠️ Color pieces array at index ${colorIndex} is invalid:`, colorPieces);
                return false;
            }
            
            // In online mode, allow empty arrays initially (pieces might be created later)
            if (isOnlineMode && colorPieces.length === 0) {
                console.log(`📝 Online mode: Color ${colorIndex} has no pieces yet, this is normal during initialization`);
                return true; // Allow empty arrays in online mode during initialization
            }
            
            if (colorPieces.length === 0) {
                console.warn(`⚠️ Color pieces array at index ${colorIndex} is empty:`, colorPieces);
                return false;
            }
            
            return colorPieces.every(piece => {
                if (!piece || !piece.domElement) {
                    console.warn(`⚠️ Piece missing or has no DOM element:`, piece);
                    return false;
                }
                return true;
            });
        });

        if (allPiecesHaveDomElements) {
            console.log('✅ Pieces are properly initialized');
            return true;
        } else {
            if (isOnlineMode) {
                console.log('📝 Online mode: Pieces still initializing, this is normal');
            } else {
                console.warn('⚠️ Some pieces are missing DOM elements');
            }
            return false;
        }
    }

    function getPlayerPieces() {
        // Return whichever piece array is initialized
        return window.playerPieces || window.onlineGameState?.playerPieces;
    }

    const getPiecesInYard = (color) => {
        console.log(`🏠 getPiecesInYard called for color: ${color}`);
        console.log(`🏠 checkPieceInitialization():`, checkPieceInitialization());
        console.log(`🏠 window.colorMap:`, window.colorMap);
        
        if (!checkPieceInitialization() || !window.colorMap) {
            console.log(`🏠 Early return - pieces not initialized or colorMap missing`);
            return [];
        }
        
        const pieces = getPlayerPieces();
        console.log(`🏠 All pieces:`, pieces);
        
        const colorIndex = window.colorMap[color];
        console.log(`🏠 Color index for ${color}:`, colorIndex);
        
        const playerPieces = pieces[colorIndex];
        console.log(`🏠 Player pieces for ${color}:`, playerPieces);
        
        if (!playerPieces) {
            console.log(`🏠 No player pieces found for ${color}`);
            return [];
        }
        
        const yardPieces = playerPieces.filter(p => p.inYard && !p.isHome);
        console.log(`🏠 Yard pieces for ${color}:`, yardPieces.map(p => ({ id: p.id, inYard: p.inYard, isHome: p.isHome })));
        
        return yardPieces;
    };

    const getPiecesOnBoard = (color) => {
        if (!checkPieceInitialization() || !window.colorMap) return [];
        const pieces = getPlayerPieces();
        const playerPieces = pieces[window.colorMap[color]];
        return playerPieces ? playerPieces.filter(p => !p.inYard && !p.isHome) : [];
    };

    function clearHighlights() {
        console.log('🧹 Clearing all piece highlights...');
        const allPieces = window.playerPieces.flat();
        allPieces.forEach(piece => {
            if (piece.domElement) {
                const hadHighlight = piece.domElement.classList.contains('highlight-eligible');
                if (hadHighlight) {
                    console.log(`🧹 Removing highlight from piece ${piece.id}`);
                }
                piece.domElement.classList.remove('highlight-eligible');
                piece.domElement.onclick = null; // Remove click handlers
            }
        });
        console.log('🧹 Highlights cleared.');
    }
    
    async function animateAndMovePiece(pieceState, rolledNumber) {
        clearHighlights();

        const pathSteps = [];
        const isMovingFromYard = pieceState.inYard && rolledNumber === 6;

        if (isMovingFromYard) {
            const startCoords = window.pathCoords[pieceState.pathStartIndex];
            const startCellIndex = window.getIndex(startCoords[0], startCoords[1]);
            pathSteps.push({ cellIndex: startCellIndex, newPathStep: 0 });
        } else if (!pieceState.inYard && !pieceState.isHome) {
            for (let i = 1; i <= rolledNumber; i++) {
                const nextPathStep = pieceState.currentPathStep + i;
                let nextCellIndex;
                if (nextPathStep >= window.totalUniversalSteps) {
                    const stepsIntoHomePath = nextPathStep - window.totalUniversalSteps;
                    if (stepsIntoHomePath > 5) {
                        pathSteps.length = 0;
                        break;
                    }
                    nextCellIndex = (stepsIntoHomePath === 5)
                        ? window.homeCellIndices[pieceState.color]
                        : window.homePathCoords[pieceState.color][stepsIntoHomePath];
                } else {
                    const wrapStep = (pieceState.pathStartIndex + nextPathStep) % window.pathCoords.length;
                    const coords = window.pathCoords[wrapStep];
                    nextCellIndex = window.getIndex(coords[0], coords[1]);
                }
                pathSteps.push({ cellIndex: nextCellIndex, newPathStep: nextPathStep });
            }
        }

        if (pathSteps.length > 0) {
            const animationStepDuration = 150;
            const pauseBetweenHops = 25;
            let lastKnownPosition = pieceState.currentPos;

            for (const step of pathSteps) {
                const fromIndex = lastKnownPosition;
                const toIndex = step.cellIndex;
                const fromCol = fromIndex % window.boardSize;
                const fromRow = Math.floor(fromIndex / window.boardSize);
                const toCol = toIndex % window.boardSize;
                const toRow = Math.floor(toIndex / window.boardSize);
                const dx = Math.sign(toCol - fromCol);
                const dy = Math.sign(toRow - fromRow);
                const cellWidth = 48;
                
                pieceState.domElement.classList.add('hopping');
                pieceState.domElement.style.transform = `translateY(-40px) scale(1.25)`;
                await new Promise(resolve => setTimeout(resolve, animationStepDuration));
                
                const travelX = dx * cellWidth;
                const travelY = dy * cellWidth - 40;
                pieceState.domElement.style.transform = `translate(${travelX}px, ${travelY}px) scale(1.25)`;
                await new Promise(resolve => setTimeout(resolve, animationStepDuration));
                
                // For intermediate steps during animation, don't apply stacking
                const isFinalStep = step === pathSteps[pathSteps.length - 1];
                window.movePieceDOM(pieceState, step.cellIndex, isFinalStep);
                pieceState.domElement.classList.remove('hopping');
                pieceState.domElement.style.transform = '';
                
                // Play piece movement sound for this step
                if (window.playPieceMovementSound) {
                    try {
                        window.playPieceMovementSound(1); // Play sound for 1 step
                    } catch (error) {
                        console.warn('🎵 Could not play piece movement sound:', error);
                    }
                }
                
                lastKnownPosition = toIndex;
                await new Promise(resolve => setTimeout(resolve, pauseBetweenHops));
            }

            // The calls to updatePiecesInCell have been removed from here.

            const finalStep = pathSteps[pathSteps.length - 1];
            pieceState.currentPathStep = finalStep.newPathStep;
            pieceState.inYard = false;
            let reachedHomeThisTurn = (finalStep.newPathStep === window.totalUniversalSteps + 5);
            if (reachedHomeThisTurn) pieceState.isHome = true;

            if (typeof window.handlePieceCapture === 'function') {
                window.handlePieceCapture(pieceState, finalStep.cellIndex, rolledNumber, captureOccurred => {
                    const extraTurns = [];
                    if (captureOccurred) extraTurns.push('capture');
                    if (reachedHomeThisTurn) extraTurns.push('home');
                    if (rolledNumber === 6) extraTurns.push('six'); // PATCH: always add 'six' for a 6 roll
                    
                    console.log("🎯 Piece movement completed. Extra turns:", extraTurns);
                    console.log("🎯 Capture occurred:", captureOccurred);
                    console.log("🎯 Reached home this turn:", reachedHomeThisTurn);
                    
                    // EXACTLY like offline: Call appropriate game manager
                    if (window.onlineGameManager && window.onlineGameManager.isActive()) {
                        window.onlineGameManager.notifyPieceMoved({ extraTurns });
                    } else if (window.gameManager && typeof window.gameManager.notifyPieceMoved === 'function') {
                        window.gameManager.notifyPieceMoved({ extraTurns });
                    } else {
                        console.error('❌ No game manager available to notify about piece movement');
                    }
                });
            } else {
                const extraTurns = [];
                if (reachedHomeThisTurn) extraTurns.push('home');
                if (rolledNumber === 6) extraTurns.push('six'); // PATCH: always add 'six' for a 6 roll
                
                console.log("🎯 Piece movement completed (no capture logic). Extra turns:", extraTurns);
                console.log("🎯 Reached home this turn:", reachedHomeThisTurn);
                
                // EXACTLY like offline: Call appropriate game manager
                if (window.onlineGameManager && window.onlineGameManager.isActive()) {
                    window.onlineGameManager.notifyPieceMoved({ extraTurns });
                } else if (window.gameManager && typeof window.gameManager.notifyPieceMoved === 'function') {
                    window.gameManager.notifyPieceMoved({ extraTurns });
                } else {
                    console.error('❌ No game manager available to notify about piece movement');
                }
            }
        }
    }

    function handlePieceClick(pieceState, rolledNumber) {
        clearHighlights();
        
        // CRITICAL VALIDATION: Enforce offline game rules strictly
        if (pieceState.inYard && rolledNumber !== 6) {
            console.error(`INVALID MOVE ATTEMPT: Trying to move yard piece ${pieceState.id} with roll ${rolledNumber}. Only 6 allows yard pieces to move!`);
            return; // Block the move completely
        }
        
        // Check if we're in online mode
        if (window.onlineGameManager && window.onlineGameManager.isActive()) {
            // In online mode, use the API to move piece
            console.log(`Online mode: Moving piece ${pieceState.id} with roll ${rolledNumber}`);
            window.onlineGameManager.movePiece(pieceState.id);
        } else {
            // In offline mode, use local animation
            console.log(`Offline mode: Animating piece ${pieceState.id} with roll ${rolledNumber}`);
            animateAndMovePiece(pieceState, rolledNumber);
        }
    }

    // Store previous game state for animation comparison
    let previousGameState = null;
    let isAnimating = false;

    async function animateOnlinePieceMove(piece, fromState, toState, rolledNumber) {
        console.log('🎬 ANIMATING online piece move:', { 
            piece: piece.id, 
            fromState: { inYard: fromState.inYard, isHome: fromState.isHome, step: fromState.currentPathStep },
            toState: { inYard: toState.inYard, isHome: toState.isHome, step: toState.currentPathStep },
            rolledNumber,
            isMovingFromYard: fromState.inYard && rolledNumber === 6
        });
        
        isAnimating = true; // Set animation flag
        
        const pathSteps = [];
        const isMovingFromYard = fromState.inYard && rolledNumber === 6;

        if (isMovingFromYard) {
            // Moving from yard to start position (only on 6)
            console.log('🏠➡️🎯 Moving piece from yard with 6');
            const startCoords = window.pathCoords[piece.pathStartIndex];
            const startCellIndex = window.getIndex(startCoords[0], startCoords[1]);
            pathSteps.push({ cellIndex: startCellIndex, newPathStep: 0 });
        } else if (!fromState.inYard && !toState.inYard) {
            // Moving along the path or to home - calculate each step like offline mode
            console.log('🎯➡️🎯 Moving piece along path/to home from step', fromState.currentPathStep, 'to step', toState.currentPathStep, 'with roll', rolledNumber);
            
            for (let i = 1; i <= rolledNumber; i++) {
                const nextPathStep = fromState.currentPathStep + i;
                
                // Don't go beyond what the server calculated
                if (nextPathStep > toState.currentPathStep) {
                    console.log(`⏹️ Breaking at step ${i} as server only moved to step ${toState.currentPathStep}`);
                    break;
                }
                
                let nextCellIndex;
                if (nextPathStep >= window.totalUniversalSteps) {
                    // Moving into or within home path
                    const stepsIntoHomePath = nextPathStep - window.totalUniversalSteps;
                    if (stepsIntoHomePath > 5) {
                        console.log('⏹️ Breaking - would exceed home path');
                        break;
                    }
                    if (stepsIntoHomePath === 5) {
                        // Reaching the final home cell
                        nextCellIndex = window.homeCellIndices[piece.color];
                        console.log(`🏠 Step ${i}: Moving to final home cell at index ${nextCellIndex}`);
                    } else {
                        // Moving along home path
                        nextCellIndex = window.homePathCoords[piece.color][stepsIntoHomePath];
                        console.log(`🏠 Step ${i}: Moving to home path step ${stepsIntoHomePath} at index ${nextCellIndex}`);
                    }
                } else {
                    // Moving along main path
                    const wrapStep = (piece.pathStartIndex + nextPathStep) % window.pathCoords.length;
                    const coords = window.pathCoords[wrapStep];
                    nextCellIndex = window.getIndex(coords[0], coords[1]);
                    console.log(`🛤️ Step ${i}: Moving to main path step ${nextPathStep} at index ${nextCellIndex}`);
                }
                pathSteps.push({ cellIndex: nextCellIndex, newPathStep: nextPathStep });
            }
        } else if (toState.isHome && !fromState.isHome) {
            // Special case: direct move to home (shouldn't normally happen but let's handle it)
            console.log('🏠 Special case: Moving directly to home');
            const homeCellIndex = window.homeCellIndices[piece.color];
            pathSteps.push({ cellIndex: homeCellIndex, newPathStep: toState.currentPathStep });
        } else {
            console.log('❌ No animation case matched:', {
                fromYard: fromState.inYard,
                toYard: toState.inYard, 
                fromHome: fromState.isHome,
                toHome: toState.isHome
            });
        }

        console.log('📋 Calculated animation steps:', pathSteps.length, 'steps:', pathSteps);

        if (pathSteps.length > 0) {
            const animationStepDuration = 150; // Same as offline mode
            const pauseBetweenHops = 25; // Same as offline mode
            let lastKnownPosition = piece.currentPos;

            console.log('🎬 Starting animation with', pathSteps.length, 'steps');

            for (let stepIndex = 0; stepIndex < pathSteps.length; stepIndex++) {
                const step = pathSteps[stepIndex];
                const fromIndex = lastKnownPosition;
                const toIndex = step.cellIndex;
                
                console.log(`🎬 Animating step ${stepIndex + 1}/${pathSteps.length}: from cell ${fromIndex} to cell ${toIndex}`);
                
                // Calculate movement direction for animation
                const fromCol = fromIndex % window.boardSize;
                const fromRow = Math.floor(fromIndex / window.boardSize);
                const toCol = toIndex % window.boardSize;
                const toRow = Math.floor(toIndex / window.boardSize);
                const dx = Math.sign(toCol - fromCol);
                const dy = Math.sign(toRow - fromRow);
                const cellWidth = 48;
                
                // Step 1: Hop up and scale
                piece.domElement.classList.add('hopping');
                piece.domElement.style.transition = 'transform 0.3s ease-in-out'; // Use CSS transition
                piece.domElement.style.transform = `translateY(-40px) scale(1.25)`;
                await new Promise(resolve => setTimeout(resolve, animationStepDuration));
                
                // Step 2: Move horizontally while still elevated
                const travelX = dx * cellWidth;
                const travelY = dy * cellWidth - 40; // Keep elevated
                piece.domElement.style.transform = `translate(${travelX}px, ${travelY}px) scale(1.25)`;
                await new Promise(resolve => setTimeout(resolve, animationStepDuration));
                
                // Step 3: Land at target position
                window.movePieceDOM(piece, step.cellIndex);
                piece.domElement.classList.remove('hopping');
                piece.domElement.style.transition = ''; // Clear transition
                piece.domElement.style.transform = ''; // Clear transform
                
                lastKnownPosition = toIndex;
                
                // Pause between hops (except for last step)
                if (stepIndex < pathSteps.length - 1) {
                    await new Promise(resolve => setTimeout(resolve, pauseBetweenHops));
                }
            }
            
            console.log('✅ Animation completed successfully');
        } else {
            console.log('⚠️ No animation steps calculated, moving directly');
            // No animation needed, just update position
            if (toState.isHome) {
                const homeCellIndex = window.homeCellIndices[piece.color];
                window.movePieceDOM(piece, homeCellIndex);
            } else if (toState.inYard) {
                const yardCoords = window.ludoYardPositions[piece.color][piece.index];
                const yardIndex = window.getIndex(yardCoords[0], yardCoords[1]);
                window.movePieceDOM(piece, yardIndex);
            } else {
                let cellIndex;
                if (toState.currentPathStep >= window.totalUniversalSteps) {
                    const homePathStep = toState.currentPathStep - window.totalUniversalSteps;
                    cellIndex = window.homePathCoords[piece.color][homePathStep];
                } else {
                    const wrapIndex = (piece.pathStartIndex + toState.currentPathStep) % window.pathCoords.length;
                    const coords = window.pathCoords[wrapIndex];
                    cellIndex = window.getIndex(coords[0], coords[1]);
                }
                window.movePieceDOM(piece, cellIndex);
            }
        }

        // Update piece state to match server state
        piece.inYard = toState.inYard;
        piece.isHome = toState.isHome;
        piece.currentPathStep = toState.currentPathStep;
        
        console.log('✅ Animation complete, piece state updated:', {
            id: piece.id,
            inYard: piece.inYard,
            isHome: piece.isHome,
            currentPathStep: piece.currentPathStep
        });
        
        isAnimating = false; // Clear animation flag
    }

    /**
     * Hopping piece animation based on offline mode technique
     * This works for ALL movements: yard->board, board->board, board->home
     * Returns a Promise that resolves when animation completes
     */
    async function animateOnlinePieceWithHopping(piece, fromState, toState, rolledNumber) {
        return new Promise(async (resolve) => {
            console.log('🐰 HOPPING ANIMATION for piece:', { 
                piece: piece.id, 
                from: { inYard: fromState.inYard, isHome: fromState.isHome, step: fromState.currentPathStep },
                to: { inYard: toState.inYard, isHome: toState.isHome, step: toState.currentPathStep },
                rolledNumber
            });
            
            isAnimating = true;
            const pathSteps = [];
            
            // Build the path steps exactly like offline mode
            if (fromState.inYard && rolledNumber === 6) {
                // Moving from yard to start position
                console.log('🏠➡️🎯 Yard to board movement');
                const startCoords = window.pathCoords[piece.pathStartIndex];
                const startCellIndex = window.getIndex(startCoords[0], startCoords[1]);
                pathSteps.push({ cellIndex: startCellIndex, newPathStep: 0 });
            } else if (!fromState.inYard && !fromState.isHome) {
                // Moving along the path - calculate each hop step
                console.log('🎯➡️🎯 Board movement from step', fromState.currentPathStep, 'to step', toState.currentPathStep);
                
                for (let i = 1; i <= rolledNumber; i++) {
                    const nextPathStep = fromState.currentPathStep + i;
                    
                    // Don't go beyond what the server calculated
                    if (nextPathStep > toState.currentPathStep) {
                        console.log(`⏹️ Breaking at step ${i} as server only moved to step ${toState.currentPathStep}`);
                        break;
                    }
                    
                    let nextCellIndex;
                    if (nextPathStep >= window.totalUniversalSteps) {
                        // Moving into/within home path
                        const stepsIntoHomePath = nextPathStep - window.totalUniversalSteps;
                        if (stepsIntoHomePath > 5) {
                            console.log('⏹️ Breaking - would exceed home path');
                            break;
                        }
                        if (stepsIntoHomePath === 5) {
                            // Final home cell
                            nextCellIndex = window.homeCellIndices[piece.color];
                            console.log(`🏠 Step ${i}: Final home at ${nextCellIndex}`);
                        } else {
                            // Home path step
                            nextCellIndex = window.homePathCoords[piece.color][stepsIntoHomePath];
                            console.log(`🏠 Step ${i}: Home path at ${nextCellIndex}`);
                        }
                    } else {
                        // Main path step
                        const wrapStep = (piece.pathStartIndex + nextPathStep) % window.pathCoords.length;
                        const coords = window.pathCoords[wrapStep];
                        nextCellIndex = window.getIndex(coords[0], coords[1]);
                        console.log(`🛤️ Step ${i}: Main path at ${nextCellIndex}`);
                    }
                    
                    pathSteps.push({ cellIndex: nextCellIndex, newPathStep: nextPathStep });
                }
            }
            
            console.log('🐰 Hopping path:', pathSteps.length, 'steps:', pathSteps);
            
            if (pathSteps.length === 0) {
                console.log('⚠️ No hopping steps, updating directly');
                updatePieceStateAndPosition(piece, toState);
                isAnimating = false;
                resolve(); // Resolve immediately
                return;
            }
            
            // HOPPING ANIMATION - exactly like offline mode
            const animationStepDuration = 150; // Same as offline
            const pauseBetweenHops = 25; // Same as offline  
            let lastKnownPosition = piece.currentPos;
            
            console.log('🐰 Starting hopping animation with', pathSteps.length, 'hops');
            
            for (let hopIndex = 0; hopIndex < pathSteps.length; hopIndex++) {
                const step = pathSteps[hopIndex];
                const fromIndex = lastKnownPosition;
                const toIndex = step.cellIndex;
                
                console.log(`🐰 Hop ${hopIndex + 1}/${pathSteps.length}: from cell ${fromIndex} to cell ${toIndex}`);
                
                // Calculate movement direction for hop
                const fromCol = fromIndex % window.boardSize;
                const fromRow = Math.floor(fromIndex / window.boardSize);
                const toCol = toIndex % window.boardSize;
                const toRow = Math.floor(toIndex / window.boardSize);
                const dx = Math.sign(toCol - fromCol);
                const dy = Math.sign(toRow - fromRow);
                const cellWidth = 48;
                
                // STEP 1: Hop up and scale (exactly like offline)
                piece.domElement.classList.add('hopping');
                piece.domElement.style.transform = `translateY(-40px) scale(1.25)`;
                await new Promise(resolve => setTimeout(resolve, animationStepDuration));
                
                // STEP 2: Move horizontally while still elevated (exactly like offline)
                const travelX = dx * cellWidth;
                const travelY = dy * cellWidth - 40; // Keep elevated (-40px)
                piece.domElement.style.transform = `translate(${travelX}px, ${travelY}px) scale(1.25)`;
                await new Promise(resolve => setTimeout(resolve, animationStepDuration));
                
                // STEP 3: Land at target position (exactly like offline)
                // During animation, don't apply stacking - just move the piece
                const targetCell = window.cells[step.cellIndex];
                if (targetCell) {
                    // Remove piece from current position
                    piece.domElement.remove();
                    
                    // Find or create target holder
                    let targetHolder = targetCell.querySelector('.holder');
                    if (!targetHolder) {
                        targetHolder = document.createElement('div');
                        targetHolder.className = 'holder temp-holder';
                        targetCell.appendChild(targetHolder);
                    }
                    
                    // Add piece to target holder
                    targetHolder.appendChild(piece.domElement);
                    piece.currentPos = step.cellIndex;
                    
                    // During animation - just center the piece without stacking
                    piece.domElement.style.left = '50%';
                    piece.domElement.style.top = '50%';
                    piece.domElement.style.transform = 'translate(-50%, -50%)';
                    piece.domElement.style.zIndex = 100;
                }
                
                piece.domElement.classList.remove('hopping');
                piece.domElement.style.transform = '';
                
                // Play piece movement sound for this step
                if (window.playPieceMovementSound) {
                    try {
                        window.playPieceMovementSound(1); // Play sound for 1 step
                    } catch (error) {
                        console.warn('🎵 Could not play piece movement sound:', error);
                    }
                }
                
                lastKnownPosition = toIndex;
                
                // Pause between hops (except for last hop)
                if (hopIndex < pathSteps.length - 1) {
                    await new Promise(resolve => setTimeout(resolve, pauseBetweenHops));
                }
            }
            
            console.log('✅ Hopping animation completed');
            
            // Update piece state to match server state
            updatePieceStateAndPosition(piece, toState);
            isAnimating = false;
            
            // CRITICAL: Apply final stacking at the destination cell
            const finalCellIndex = piece.currentPos;
            const finalCell = window.cells[finalCellIndex];
            if (finalCell) {
                const finalHolder = finalCell.querySelector('.holder');
                if (finalHolder) {
                    const piecesInFinalCell = finalHolder.querySelectorAll('.ludo-piece');
                    console.log(`🎯 Final destination cell ${finalCellIndex} has ${piecesInFinalCell.length} pieces`);
                    
                    if (piecesInFinalCell.length > 1) {
                        // Apply stacking for final destination
                        console.log(`🔄 Applying stacking at final destination cell ${finalCellIndex}`);
                        if (typeof window.updatePiecesInCell === 'function') {
                            window.updatePiecesInCell(finalHolder);
                        }
                    } else if (piecesInFinalCell.length === 1) {
                        // Ensure single piece is centered
                        console.log(`🎯 Centering single piece at final destination cell ${finalCellIndex}`);
                        const singlePiece = piecesInFinalCell[0];
                        singlePiece.style.left = '50%';
                        singlePiece.style.top = '50%';
                        singlePiece.style.transform = 'translate(-50%, -50%)';
                        singlePiece.style.zIndex = 100;
                        singlePiece.classList.remove('stacked', 'stacking');
                    }
                }
            }
            
            // CRITICAL: Update stacking for the cell the piece left
            if (fromState && fromState.currentPathStep !== toState.currentPathStep) {
                let fromCellIndex;
                if (fromState.inYard) {
                    const yardCoords = window.ludoYardPositions[fromState.color][fromState.index];
                    fromCellIndex = window.getIndex(yardCoords[0], yardCoords[1]);
                } else if (fromState.isHome) {
                    fromCellIndex = window.homeCellIndices[fromState.color];
                } else {
                    if (fromState.currentPathStep >= window.totalUniversalSteps) {
                        const homePathStep = fromState.currentPathStep - window.totalUniversalSteps;
                        fromCellIndex = window.homePathCoords[fromState.color][homePathStep];
                    } else {
                        const wrapIndex = (piece.pathStartIndex + fromState.currentPathStep) % window.pathCoords.length;
                        const coords = window.pathCoords[wrapIndex];
                        fromCellIndex = window.getIndex(coords[0], coords[1]);
                    }
                }
                
                console.log(`🔄 Piece moved from cell ${fromCellIndex}, updating stacking`);
                if (typeof window.removeStackingFromCell === 'function') {
                    window.removeStackingFromCell(fromCellIndex);
                }
            }
            

            
            // CRITICAL: After animation completes, check for piece captures
            if (!piece.inYard && !piece.isHome) {
                // Calculate the final cell index where the piece landed
                let finalCellIndex;
                if (piece.currentPathStep >= window.totalUniversalSteps) {
                    // Piece is in home path
                    const homePathStep = piece.currentPathStep - window.totalUniversalSteps;
                    finalCellIndex = window.homePathCoords[piece.color][homePathStep];
                } else {
                    // Piece is on main path
                    const wrapIndex = (piece.pathStartIndex + piece.currentPathStep) % window.pathCoords.length;
                    const coords = window.pathCoords[wrapIndex];
                    finalCellIndex = window.getIndex(coords[0], coords[1]);
                }
                
                console.log('🎯 Checking for captures after animation - piece:', piece.id, 'at cell:', finalCellIndex);
                
                // Call piece capture logic exactly like offline mode
                if (typeof window.handlePieceCapture === 'function') {
                    window.handlePieceCapture(piece, finalCellIndex, rolledNumber, (captureOccurred) => {
                        if (captureOccurred) {
                            console.log('🎯 Capture animation completed for piece:', piece.id);
                            // In online mode, extra turns are handled by the server
                        } else {
                            console.log('🛡️ No capture (safe point, same color, or no opponents) for piece:', piece.id);
                        }
                    });
                } else {
                    console.error('❌ handlePieceCapture function not available');
                }
            }
            
            resolve(); // Resolve the promise when animation is complete
        });
    }
    
    /**
     * Helper function to update piece state and position
     */
    function updatePieceStateAndPosition(piece, serverState) {
        piece.inYard = serverState.inYard;
        piece.isHome = serverState.isHome;
        piece.currentPathStep = serverState.currentPathStep;
        
        console.log('✅ Updated piece state:', {
            id: piece.id,
            inYard: piece.inYard,
            isHome: piece.isHome,
            currentPathStep: piece.currentPathStep
        });
    }

    // Add retry counter for dice roll processing
    let diceRollRetryCount = 0;
    const MAX_DICE_ROLL_RETRIES = 10;

    function processDiceRoll(rolledNumber, playerColor) {
        console.log(`=== PROCESSING DICE ROLL: ${rolledNumber} for ${playerColor} ===`);
        console.log(`🎲 DEBUG: processDiceRoll called with number: ${rolledNumber}, type: ${typeof rolledNumber}`);
        console.log(`🎲 DEBUG: Player color: ${playerColor}, isAnimating: ${isAnimating}`);
        
        // Debug: Check if colorMap is available
        console.log(`🎯 window.colorMap:`, window.colorMap);
        console.log(`🎯 window.colorMap[${playerColor}]:`, window.colorMap ? window.colorMap[playerColor] : 'undefined');
        
        // Don't process if pieces are animating
        if (isAnimating) {
            console.log('Pieces are animating, skipping dice roll processing');
            return;
        }
        
        // Check initialization with retry limit
        if (!checkPieceInitialization()) {
            diceRollRetryCount++;
            if (diceRollRetryCount >= MAX_DICE_ROLL_RETRIES) {
                console.error('❌ Max retries reached for piece initialization in dice roll. Stopping processing.');
                diceRollRetryCount = 0; // Reset for next time
                return;
            }
            
            // Use longer delay for online mode
            const isOnlineMode = window.onlineGameManager && window.onlineGameManager.isActive();
            const delay = isOnlineMode ? 200 : 100; // 200ms for online, 100ms for offline
            
            console.warn(`Pieces not initialized for dice roll, retrying in ${delay}ms (attempt ${diceRollRetryCount}/${MAX_DICE_ROLL_RETRIES})`);
            setTimeout(() => processDiceRoll(rolledNumber, playerColor), delay);
            return;
        }

        // Reset retry counter on success
        diceRollRetryCount = 0;

        clearHighlights();

        // Fix for stuck pieces, now without calling updatePiecesInCell
        getPiecesInYard(playerColor).forEach(piece => {
            if (typeof piece.index !== 'number') return;
            const yardCoords = window.ludoYardPositions[piece.color][piece.index];
            const yardIndex = window.getIndex(yardCoords[0], yardCoords[1]);
            const parentCell = window.cells[yardIndex];
            const correctHolder = parentCell.querySelector(`.yard-holder.${piece.color}[data-holder-id="${piece.color}-holder-${piece.index + 1}"]`);
            const isInTemp = piece.domElement.parentElement && !piece.domElement.parentElement.classList.contains('yard-holder');

            if (isInTemp && correctHolder) {
                console.log(`Fixing DOM for captured piece ${piece.id}: Moving to correct yard-holder.`);
                correctHolder.appendChild(piece.domElement);
                piece.currentPos = yardIndex;
            }
        });

        const eligiblePieces = [];

        // Debug: Show all pieces for this player
        const allPlayerPieces = getPlayerPieces();
        const playerColorIndex = window.colorMap[playerColor];
        const allPiecesForPlayer = allPlayerPieces[playerColorIndex] || [];
        console.log(`🔍 All pieces for ${playerColor}:`, allPiecesForPlayer.map(p => ({
            id: p.id,
            inYard: p.inYard,
            isHome: p.isHome,
            currentPathStep: p.currentPathStep,
            hasDomElement: !!p.domElement
        })));

        // CRITICAL: Only add yard pieces if rolled EXACTLY a 6 (following offline rules)
        console.log(`🎲 DEBUG: Checking if rolledNumber (${rolledNumber}) === 6`);
        if (rolledNumber === 6) {
            const yardPieces = getPiecesInYard(playerColor);
            console.log(`✅ Rolled a 6! Adding ${yardPieces.length} yard pieces to eligible list:`, yardPieces.map(p => p.id));
            console.log(`🎲 DEBUG: Yard pieces details:`, yardPieces.map(p => ({ 
                id: p.id, 
                inYard: p.inYard, 
                isHome: p.isHome, 
                color: p.color,
                hasDomElement: !!p.domElement
            })));
            console.log(`✅ Yard pieces details:`, yardPieces.map(p => ({ 
                id: p.id, 
                inYard: p.inYard, 
                isHome: p.isHome, 
                color: p.color,
                hasDomElement: !!p.domElement
            })));
            eligiblePieces.push(...yardPieces);
        } else {
            const yardPieces = getPiecesInYard(playerColor);
            console.log(`❌ Rolled ${rolledNumber} (not 6), ${yardPieces.length} yard pieces are NOT eligible:`, yardPieces.map(p => p.id));
        }

        // Check pieces on board (same logic as offline)
        const boardPieces = getPiecesOnBoard(playerColor);
        console.log(`Checking ${boardPieces.length} pieces on board for movement with roll ${rolledNumber}`);
        
        getPiecesOnBoard(playerColor).forEach(piece => {
            let wouldBeHome = false;
            let canMove = true;

            if (piece.currentPathStep >= window.totalUniversalSteps) {
                const homeRel = piece.currentPathStep - window.totalUniversalSteps;
                const newHome = homeRel + rolledNumber;
                if (newHome > 5) {
                    canMove = false;
                } else if (newHome === 5) {
                    wouldBeHome = true;
                }
            } else {
                const targetPathStep = piece.currentPathStep + rolledNumber;
                if (targetPathStep > window.totalUniversalSteps + 5) {
                    canMove = false;
                } else if (targetPathStep >= window.totalUniversalSteps) {
                    const stepsIntoHomePath = targetPathStep - window.totalUniversalSteps;
                    if (stepsIntoHomePath > 5) {
                        canMove = false;
                    } else if (stepsIntoHomePath === 5) {
                        wouldBeHome = true;
                    }
                }
            }

            if (canMove && !wouldBeHome) {
                let blocking = false;
                let checkSteps = rolledNumber;
                let currentCheckStep = piece.currentPathStep;
                while(checkSteps > 0) {
                    currentCheckStep++;
                    let checkCellIndex;
                    if (currentCheckStep >= window.totalUniversalSteps) {
                        const homeRel = currentCheckStep - window.totalUniversalSteps;
                        checkCellIndex = window.homePathCoords[piece.color][homeRel];
                    } else {
                        const wrapIndex = (piece.pathStartIndex + currentCheckStep) % window.pathCoords.length;
                        const coords = window.pathCoords[wrapIndex];
                        checkCellIndex = window.getIndex(coords[0], coords[1]);
                    }
                    if (currentCheckStep <= window.totalUniversalSteps + 5) {
                        const piecesAtCheckCell = window.playerPieces.flat().filter(p => p.currentPos === checkCellIndex && p.color === playerColor && p !== piece);
                        if (piecesAtCheckCell.length >= 2 && typeof window.isSafePoint === 'function' && !window.isSafePoint(checkCellIndex)) {
                            blocking = true;
                            break;
                        }
                    }
                    checkSteps--;
                }
                if (!blocking) {
                    console.log(`✅ Board piece ${piece.id} can move ${rolledNumber} steps from step ${piece.currentPathStep}`);
                    eligiblePieces.push(piece);
                } else {
                    console.log(`❌ Board piece ${piece.id} blocked by own pieces`);
                }
            } else if (canMove && wouldBeHome) {
                console.log(`✅ Board piece ${piece.id} can move ${rolledNumber} steps and reach home`);
                eligiblePieces.push(piece);
            } else {
                console.log(`❌ Board piece ${piece.id} cannot move: canMove=${canMove}, wouldBeHome=${wouldBeHome}`);
            }
        });

        console.log(`📋 FINAL ELIGIBLE PIECES for roll ${rolledNumber}:`, eligiblePieces.map(p => ({ 
            id: p.id, 
            inYard: p.inYard, 
            currentPathStep: p.currentPathStep,
            eligible: p.inYard ? (rolledNumber === 6) : true
        })));
        console.log(`🎲 DEBUG: Total eligible pieces: ${eligiblePieces.length}`);
        console.log(`🎲 DEBUG: Eligible pieces breakdown:`, {
            yardPieces: eligiblePieces.filter(p => p.inYard).length,
            boardPieces: eligiblePieces.filter(p => !p.inYard && !p.isHome).length,
            homePieces: eligiblePieces.filter(p => p.isHome).length
        });

        // Add debugging for piece highlighting
        console.log(`🎯 About to highlight ${eligiblePieces.length} eligible pieces...`);

        if (eligiblePieces.length === 1) {
            // In online mode, we need to be careful about timing
            if (window.onlineGameManager && window.onlineGameManager.isActive()) {
                console.log(`🎯 Single eligible piece in online mode: ${eligiblePieces[0].id} - just highlighting for now`);
                // In online mode, just highlight the piece - the dice animation should complete first
                // The actual movement will be triggered by the pieceMoved event from server
                eligiblePieces[0].domElement.classList.add('highlight-eligible');
                eligiblePieces[0].domElement.onclick = () => handlePieceClick(eligiblePieces[0], rolledNumber);
                
                // Store the single piece for potential auto-movement after dice animation
                window.singleEligiblePiece = eligiblePieces[0];
                window.singleEligiblePieceRoll = rolledNumber;
            } else {
                // In offline mode, auto-move immediately (original behavior)
                console.log(`🎯 Auto-moving single eligible piece in offline mode: ${eligiblePieces[0].id}`);
                handlePieceClick(eligiblePieces[0], rolledNumber);
            }
        } else if (eligiblePieces.length > 1) {
            console.log(`🔍 Highlighting ${eligiblePieces.length} eligible pieces for selection`);
            eligiblePieces.forEach(piece => {
                console.log(`🎯 Adding highlight and click handler to piece ${piece.id}`);
                piece.domElement.classList.add('highlight-eligible');
                piece.domElement.onclick = () => {
                    console.log(`🎯 Piece ${piece.id} clicked!`);
                    handlePieceClick(piece, rolledNumber);
                };
                // Add a test click to verify the handler is attached
                console.log(`🎯 Piece ${piece.id} DOM element:`, piece.domElement);
                console.log(`🎯 Piece ${piece.id} has onclick handler:`, piece.domElement.onclick);
            });
        } else {
            console.log('❌ No eligible pieces found for this roll');
            console.log('❌ Rolled number:', rolledNumber);
            console.log('❌ Player color:', playerColor);
            
            // No eligible pieces - notify the appropriate game manager
            if (window.onlineGameManager && window.onlineGameManager.isActive()) {
                console.log('🎯 Calling onlineGameManager.notifyNoEligibleMoves()');
                window.onlineGameManager.notifyNoEligibleMoves();
            } else if (window.gameManager && typeof window.gameManager.notifyNoEligibleMoves === 'function') {
                console.log('🎯 Calling gameManager.notifyNoEligibleMoves()');
                window.gameManager.notifyNoEligibleMoves();
            } else {
                console.error('❌ No game manager available to notify about no eligible moves');
            }
        }
        
        console.log(`=== END DICE ROLL PROCESSING ===`);
    }

    // Add retry counter to prevent infinite loops
    let syncRetryCount = 0;
    const MAX_SYNC_RETRIES = 10;

    function syncPiecePositions(gameState) {
        if (!gameState || !gameState.players) return;

        // Check initialization with retry limit
        if (!checkPieceInitialization()) {
            syncRetryCount++;
            if (syncRetryCount >= MAX_SYNC_RETRIES) {
                console.error('❌ Max retries reached for piece initialization. Stopping sync.');
                syncRetryCount = 0; // Reset for next time
                return;
            }
            
            // Use longer delay for online mode
            const isOnlineMode = window.onlineGameManager && window.onlineGameManager.isActive();
            const delay = isOnlineMode ? 200 : 100; // 200ms for online, 100ms for offline
            
            console.warn(`Pieces not initialized, retrying in ${delay}ms (attempt ${syncRetryCount}/${MAX_SYNC_RETRIES})`);
            setTimeout(() => syncPiecePositions(gameState), delay);
            return;
        }

        // Reset retry counter on success
        syncRetryCount = 0;

        console.log('🔄 SYNCING piece positions with game state:', {
            lastRolledNumber: gameState.lastRolledNumber,
            canMovePiece: gameState.canMovePiece,
            hasMovedPiece: gameState.hasMovedPiece,
            isOnlineMode: window.onlineGameManager && window.onlineGameManager.isActive()
        });

        gameState.players.forEach(player => {
            if (!player.pieces) return;

            player.pieces.forEach(serverPiece => {
                // Get all pieces as a flat array, with safety check
                const pieces = getPlayerPieces();
                const allPieces = pieces.reduce((acc, curr) => acc.concat(curr || []), []);
                
                const localPiece = allPieces.find(p => 
                    p.color === serverPiece.color && p.index === serverPiece.index
                );

                if (!localPiece) return;

                // Check if this piece has moved since last state
                const previousPiece = previousGameState?.players
                    ?.find(p => p.id === player.id)?.pieces
                    ?.find(p => p.color === serverPiece.color && p.index === serverPiece.index);

                const hasMovedPosition = previousPiece && (
                    previousPiece.inYard !== serverPiece.inYard ||
                    previousPiece.isHome !== serverPiece.isHome ||
                    previousPiece.currentPathStep !== serverPiece.currentPathStep
                );

                if (hasMovedPosition) {
                    console.log(`🔄 Piece ${localPiece.id} has moved:`, {
                        from: { inYard: previousPiece.inYard, isHome: previousPiece.isHome, step: previousPiece.currentPathStep },
                        to: { inYard: serverPiece.inYard, isHome: serverPiece.isHome, step: serverPiece.currentPathStep },
                        rolledNumber: gameState.lastRolledNumber,
                        shouldAnimate: gameState.lastRolledNumber && window.onlineGameManager && window.onlineGameManager.isActive()
                    });

                    // Calculate final cell position for capture detection
                    let finalCellIndex = null;
                    if (!serverPiece.inYard && !serverPiece.isHome) {
                        if (serverPiece.currentPathStep >= window.totalUniversalSteps) {
                            // Piece is in home path
                            const homePathStep = serverPiece.currentPathStep - window.totalUniversalSteps;
                            finalCellIndex = window.homePathCoords[serverPiece.color][homePathStep];
                        } else {
                            // Piece is on main path
                            const wrapIndex = (localPiece.pathStartIndex + serverPiece.currentPathStep) % window.pathCoords.length;
                            const coords = window.pathCoords[wrapIndex];
                            finalCellIndex = window.getIndex(coords[0], coords[1]);
                        }
                        
                        // Store capture info for processing after movement
                        // This block is no longer needed as captures are handled in animation
                    }
                }

                // CRITICAL: Animate ALL movements if we have a rolled number and are in online mode
                if (hasMovedPosition && gameState.lastRolledNumber && 
                    window.onlineGameManager && window.onlineGameManager.isActive()) {
                    // Use hopping animation for ALL movements
                    console.log('🐰 Triggering HOPPING animation for piece:', localPiece.id, 'with roll:', gameState.lastRolledNumber);
                    
                    // Animate - capture logic is now handled inside the animation function
                    animateOnlinePieceWithHopping(localPiece, previousPiece, serverPiece, gameState.lastRolledNumber);
                } else {
                    // Just update position without animation
                    if (hasMovedPosition) {
                        console.log('🔄 Updating piece position without animation:', localPiece.id);
                    }
                    updatePieceStateAndPosition(localPiece, serverPiece);

                    // Update visual position immediately
                    if (serverPiece.isHome) {
                        const homeCellIndex = window.homeCellIndices[serverPiece.color];
                        window.movePieceDOM(localPiece, homeCellIndex);
                    } else if (serverPiece.inYard) {
                        const yardCoords = window.ludoYardPositions[serverPiece.color][serverPiece.index];
                        const yardIndex = window.getIndex(yardCoords[0], yardCoords[1]);
                        window.movePieceDOM(localPiece, yardIndex);
                    } else {
                        let cellIndex;
                        if (serverPiece.currentPathStep >= window.totalUniversalSteps) {
                            const homePathStep = serverPiece.currentPathStep - window.totalUniversalSteps;
                            cellIndex = window.homePathCoords[serverPiece.color][homePathStep];
                        } else {
                            const wrapIndex = (localPiece.pathStartIndex + serverPiece.currentPathStep) % window.pathCoords.length;
                            const coords = window.pathCoords[wrapIndex];
                            cellIndex = window.getIndex(coords[0], coords[1]);
                        }
                        window.movePieceDOM(localPiece, cellIndex);
                    }
                }
            });
        });

        // Note: Capture processing is now handled individually inside animateOnlinePieceWithHopping
        // No need for batch processing of captures

        // Store current state as previous for next comparison
        previousGameState = JSON.parse(JSON.stringify(gameState));
    }

    return {
        processDiceRoll,
        clearHighlights,
        getPieceById: (pieceId) => {
            const pieces = getPlayerPieces();
            return pieces ? pieces.flat().find(p => p.id === pieceId) : null;
        },
        getPiecesInYard,
        getPiecesOnBoard,
        syncPiecePositions
    };
})();