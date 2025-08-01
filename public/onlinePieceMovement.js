window.onlinePieceMovement = (() => {
    let gameState = null;
    let currentPlayerId = null;
    let apiClient = null;

    function initialize(client, initialGameState, playerId) {
        apiClient = client;
        gameState = initialGameState;
        currentPlayerId = playerId;
        console.log('Initialized online piece movement with player:', playerId);
    }

    function clearHighlights() {
        document.querySelectorAll('.ludo-piece').forEach(piece => {
            piece.classList.remove('highlight-eligible');
            piece.onclick = null;
            piece.style.cursor = '';
        });
    }

    async function handlePieceClick(pieceState) {
        if (!gameState || !currentPlayerId) return;
        
        const currentPlayer = gameState.players.find(p => p.isCurrentPlayer);
        if (!currentPlayer || currentPlayer.id !== currentPlayerId || !gameState.canMovePiece) {
            console.log('Not allowed to move piece now');
            return;
        }

        try {
            clearHighlights();
            await apiClient.movePiece(pieceState.id);
            // Server will emit pieceMoved event which will update the game state
        } catch (error) {
            console.error('Error moving piece:', error);
        }
    }

    function highlightEligiblePieces(playerColor) {
        if (!gameState || !gameState.canMovePiece) return;

        const currentPlayer = gameState.players.find(p => p.isCurrentPlayer);
        if (!currentPlayer || currentPlayer.color !== playerColor) return;

        clearHighlights();

        // Get all pieces for the current player
        const playerPieces = window.playerPieces[window.colorMap[playerColor]] || [];
        
        // Get the rolled number from game state
        const rolledNumber = gameState.lastRolledNumber;
        console.log(`🎯 Online highlighting pieces for ${playerColor}, rolled: ${rolledNumber}`);
        
        // Filter eligible pieces based on game rules and current state
        const eligiblePieces = [];
        
        // Add yard pieces if rolled a 6 (same logic as offline)
        if (rolledNumber === 6) {
            const yardPieces = playerPieces.filter(piece => piece.inYard && !piece.isHome);
            console.log(`✅ Online: Rolled a 6! Adding ${yardPieces.length} yard pieces to eligible list:`, yardPieces.map(p => p.id));
            eligiblePieces.push(...yardPieces);
        }
        
        // Add board pieces that can move (from server state)
        const boardPieces = playerPieces.filter(piece => !piece.inYard && !piece.isHome);
        const serverEligibleBoardPieces = boardPieces.filter(piece => {
            // Check if piece can move based on server game state
            const pieceState = currentPlayer.pieces.find(p => 
                p.color === piece.color && p.index === piece.index
            );
            return pieceState && pieceState.canMove;
        });
        
        console.log(`✅ Online: Adding ${serverEligibleBoardPieces.length} board pieces to eligible list:`, serverEligibleBoardPieces.map(p => p.id));
        eligiblePieces.push(...serverEligibleBoardPieces);

        console.log(`🎯 Online: Total ${eligiblePieces.length} eligible pieces for ${playerColor}`);

        // Highlight eligible pieces
        eligiblePieces.forEach(piece => {
            if (piece.domElement) {
                piece.domElement.classList.add('highlight-eligible');
                piece.domElement.style.cursor = 'pointer';
                piece.domElement.onclick = () => handlePieceClick(piece);
                console.log(`🎯 Online: Highlighted piece ${piece.id} (inYard: ${piece.inYard})`);
            }
        });

        return eligiblePieces.length > 0;
    }

    function syncPiecePositions(newGameState) {
        if (!newGameState || !newGameState.players) {
            console.warn('Invalid game state for syncing pieces');
            return;
        }

        if (!window.playerPieces || !Array.isArray(window.playerPieces)) {
            console.warn('Local board not initialized yet');
            return;
        }

        // Update our local game state
        gameState = newGameState;

        // Sync each player's pieces
        newGameState.players.forEach(player => {
            if (!player.pieces) return;

            player.pieces.forEach(serverPiece => {
                // Get all pieces as a flat array, with safety check
                const allPieces = window.playerPieces.reduce((acc, curr) => acc.concat(curr || []), []);
                
                const localPiece = allPieces.find(p => 
                    p.color === serverPiece.color && p.index === serverPiece.index
                );

                if (!localPiece) return;

                // Update piece state from server
                localPiece.inYard = serverPiece.inYard;
                localPiece.isHome = serverPiece.isHome;
                localPiece.currentPathStep = serverPiece.currentPathStep;

                // Update visual position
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
                        // Piece is in home path
                        const homePathStep = serverPiece.currentPathStep - window.totalUniversalSteps;
                        cellIndex = window.homePathCoords[serverPiece.color][homePathStep];
                    } else {
                        // Piece is on main path
                        const wrapIndex = (localPiece.pathStartIndex + serverPiece.currentPathStep) % window.pathCoords.length;
                        const coords = window.pathCoords[wrapIndex];
                        cellIndex = window.getIndex(coords[0], coords[1]);
                    }
                    window.movePieceDOM(localPiece, cellIndex);
                }
            });
        });

        // After syncing positions, highlight eligible pieces if it's current player's turn
        const currentPlayer = gameState.players.find(p => p.isCurrentPlayer);
        if (currentPlayer && currentPlayer.id === currentPlayerId && gameState.canMovePiece) {
            highlightEligiblePieces(currentPlayer.color);
        }
    }

    // Public API
    return {
        initialize,
        syncPiecePositions,
        highlightEligiblePieces,
        clearHighlights
    };
})();
