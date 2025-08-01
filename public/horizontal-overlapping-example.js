// ====== HORIZONTAL OVERLAPPING USAGE EXAMPLE ======
// This file demonstrates how to use the new horizontal overlapping system

/**
 * Example of how to set up click handlers with the new horizontal overlapping system
 * Add this to your game initialization code
 */
function setupPieceClickHandlers() {
    // Set up click handlers for all pieces
    window.allPieces.forEach(piece => {
        piece.addEventListener('click', (event) => {
            window.handlePieceClickWithOverlapping(event, (clickedPiece) => {
                const pieceId = clickedPiece.dataset.pieceId;
                console.log(`Clicked piece: ${pieceId}`);
                
                // Your game logic here
                if (window.gameManager && typeof window.gameManager.handlePieceClick === 'function') {
                    window.gameManager.handlePieceClick(pieceId);
                }
            });
        });
    });
}

/**
 * Example of how to mark eligible pieces with the new system
 */
function markEligiblePiecesExample(eligiblePieces) {
    // This will work with horizontal overlapping
    window.markEligiblePieces(eligiblePieces);
}

/**
 * Example of how to clear eligible markings
 */
function clearEligibleMarkingsExample() {
    // This will clear all eligible piece markings
    window.clearEligibleMarkings();
}

/**
 * Example of how to move pieces with horizontal overlapping
 */
function movePieceExample(pieceState, targetCellIndex) {
    // This will move the piece and update horizontal overlapping
    window.movePieceDOM(pieceState, targetCellIndex);
}

// ====== INTEGRATION WITH EXISTING GAME MANAGER ======
// If you have an existing game manager, you can integrate it like this:

/*
// In your game manager initialization:
function initializeGameWithHorizontalOverlapping() {
    // Set up piece click handlers
    setupPieceClickHandlers();
    
    // Your existing game initialization code...
    
    // Example of marking eligible pieces when dice is rolled
    function onDiceRoll(rolledNumber, playerColor) {
        const eligiblePieces = getEligiblePieces(rolledNumber, playerColor);
        markEligiblePiecesExample(eligiblePieces);
    }
    
    // Example of handling piece selection
    function handlePieceSelection(pieceId) {
        // Your piece selection logic
        console.log(`Selected piece: ${pieceId}`);
        
        // Clear eligible markings after selection
        clearEligibleMarkingsExample();
        
        // Move the piece
        const pieceState = findPieceState(pieceId);
        const targetCell = calculateTargetCell(pieceState, rolledNumber);
        movePieceExample(pieceState, targetCell);
    }
}
*/

// ====== CSS INTEGRATION NOTES ======
/*
Make sure your CSS includes these styles for optimal horizontal overlapping:

.ludo-piece {
    position: absolute;
    width: 40px;
    height: 35px;
    filter: drop-shadow(2px 3px 5px rgba(0, 0, 0, 0.3));
    z-index: 20;
    transform-origin: center center;
    transition: all 0.3s ease-out;
    top: 50%;
    left: 50%;
    transform: translate(-50%, -50%);
    pointer-events: auto;
    cursor: pointer;
}

.ludo-piece:hover {
    transform: translate(-50%, -50%) scale(1.05);
    filter: drop-shadow(2px 3px 8px rgba(0, 0, 0, 0.5));
    z-index: 999 !important;
}

.ludo-piece.selected {
    animation: pieceSelect 0.3s ease-out;
}

@keyframes pieceSelect {
    0% { transform: translate(-50%, -50%) scale(1); }
    50% { transform: translate(-50%, -50%) scale(1.15); }
    100% { transform: translate(-50%, -50%) scale(1); }
}

.holder {
    overflow: visible;
}

.holder.temp-holder {
    overflow: visible;
}
*/

console.log("Horizontal overlapping system example loaded. Use setupPieceClickHandlers() to initialize."); 