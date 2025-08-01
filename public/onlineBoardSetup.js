// onlineBoardSetup.js - Adapted from boardSetup.js for online play

const board = document.getElementById("board");
const boardSize = 15;

// Create all 225 cell divs and append them to the board
for (let i = 0; i < 225; i++) {
    const cell = document.createElement("div");
    cell.className = "cell";
    board.appendChild(cell);
}

const cells = document.querySelectorAll(".cell");
const getIndex = (r, c) => r * boardSize + c;

// Expose necessary elements and functions globally
window.cells = cells;
window.getIndex = getIndex;
window.boardSize = boardSize;

// Game constants for online play
const GAME_CONSTANTS = {
    COLORS: ['red', 'green', 'yellow', 'blue'],
    YARD_POSITIONS: {
        red: [[2, 2], [2, 3], [3, 2], [3, 3]],
        green: [[2, 11], [2, 12], [3, 11], [3, 12]],
        yellow: [[11, 11], [11, 12], [12, 11], [12, 12]],
        blue: [[11, 2], [11, 3], [12, 2], [12, 3]]
    },
    COLOR_MAP: { red: 0, green: 1, yellow: 2, blue: 3 },
    PATH_COORDS: [
        [6, 0], [6, 1], [6, 2], [6, 3], [6, 4], [6, 5],
        [5, 6], [4, 6], [3, 6], [2, 6], [1, 6],
        [0, 6], [0, 7], [0, 8], [1, 8], [2, 8], [3, 8], [4, 8], [5, 8],
        [6, 9], [6, 10], [6, 11], [6, 12], [6, 13], [6, 14], [7, 14],
        [8, 14], [8, 13], [8, 12], [8, 11], [8, 10], [8, 9],
        [9, 8], [10, 8], [11, 8], [12, 8], [13, 8], [14, 8], [14, 7],
        [14, 6], [13, 6], [12, 6], [11, 6], [10, 6], [9, 6],
        [8, 5], [8, 4], [8, 3], [8, 2], [8, 1], [8, 0], [7, 0]
    ],
    UNIVERSAL_PATH_START_INDICES: { red: 1, green: 14, yellow: 27, blue: 40 },
    SAFE_POINTS: [[6, 1], [1, 8], [8, 13], [13, 6], [8, 2], [12, 8], [6, 12], [2, 6]]
};

// Expose game constants to window
window.ludoYardPositions = GAME_CONSTANTS.YARD_POSITIONS;
window.colorMap = GAME_CONSTANTS.COLOR_MAP;
window.pathCoords = GAME_CONSTANTS.PATH_COORDS;
window.universalPathStartIndices = GAME_CONSTANTS.UNIVERSAL_PATH_START_INDICES;
window.homePathCoords = {
    red: Array.from({length: 6}, (_, i) => getIndex(7, 1 + i)),
    green: Array.from({length: 6}, (_, i) => getIndex(1 + i, 7)),
    yellow: Array.from({length: 6}, (_, i) => getIndex(7, 13 - i)),
    blue: Array.from({length: 6}, (_, i) => getIndex(13 - i, 7))
};
window.homeCellIndices = { 
    red: getIndex(7, 6), 
    green: getIndex(6, 7), 
    yellow: getIndex(7, 8), 
    blue: getIndex(8, 7) 
};

// CRITICAL: Expose safe point coordinates for capture logic
window.coloredSafePointCoords = [[6, 1], [1, 8], [8, 13], [13, 6]];
window.hollowSafePointCoords = [[8, 2], [12, 8], [6, 12], [2, 6]];
window.totalUniversalSteps = 51; // Total steps around the board

// CRITICAL: Ensure all dependencies for isSafePoint function are available
window.boardSize = 15; // Size of the game board

// Global state for online play
window.onlineGameState = {
    allPieces: [],
    playerPieces: [[], [], [], []],
    activePlayers: new Set()
};

function drawYard(r0, c0, color) {
    for (let r = r0; r < r0 + 6; r++) {
        for (let c = c0; c < c0 + 6; c++) {
            const isBorder = r === r0 || r === r0 + 5 || c === c0 || c === c0 + 5;
            cells[getIndex(r, c)].classList.add(isBorder ? color : "white");
        }
    }
}

function placeHolderWithPiece(r, c, color, pieceId) {
    const holder = document.createElement("div");
    holder.className = `holder ${color} yard-holder`;
    holder.dataset.holderId = `${color}-holder-${pieceId.split('-')[2]}`;
    
    const piece = document.createElement("span");
    piece.className = `ludo-piece ${color}`;
    piece.dataset.pieceId = pieceId;
    
    holder.appendChild(piece);
    cells[getIndex(r, c)].appendChild(holder);
    return piece;
}

/**
 * Updates the horizontal overlapping of pieces in a given holder
 * First piece (that arrived first) stays fully visible in front
 * Later pieces overlap behind horizontally with all remaining clickable
 * @param {HTMLElement} holder - The holder element containing the pieces
 */
function updatePiecesInCell(holder) {
    const pieces = Array.from(holder.querySelectorAll('.ludo-piece'));
    const pieceCount = pieces.length;
    
    if (pieceCount === 0) return;
    
    if (pieceCount === 1) {
        // Single piece stays centered
        pieces[0].style.left = '50%';
        pieces[0].style.top = '50%';
        pieces[0].style.transform = 'translate(-50%, -50%)';
        pieces[0].style.zIndex = 100;
    } else {
        // Multiple pieces: horizontal overlapping distribution
        const totalWidth = 30; // Total spread width in percentage
        const startPos = 50 - (totalWidth / 2); // Start from left edge of spread
        const stepSize = totalWidth / (pieceCount - 1); // Equal spacing between pieces
        
        pieces.forEach((piece, index) => {
            // First piece (index 0) gets highest z-index and leftmost position
            // This ensures the first piece that arrived is always fully visible
            const leftPos = startPos + (index * stepSize);
            const zIndex = 1000 - index; // Higher z-index range to avoid conflicts (1000, 999, 998, 997...)
            
            piece.style.left = `${leftPos}%`;
            piece.style.top = '50%';
            piece.style.transform = 'translate(-50%, -50%)';
            piece.style.zIndex = zIndex;
            
            // Ensure all pieces remain clickable
            piece.style.pointerEvents = 'auto';
            piece.style.cursor = 'pointer';
        });
    }
}

/**
 * Handles piece click events with proper stacking support
 * @param {Event} event - The click event
 * @param {Function} clickHandler - The function to call when a piece is clicked
 */
window.handlePieceClick = (event, clickHandler) => {
    const piece = event.target.closest('.ludo-piece');
    if (!piece) return;
    
    // Prevent event bubbling to avoid multiple clicks
    event.stopPropagation();
    
    // Call the click handler with the piece
    if (clickHandler && typeof clickHandler === 'function') {
        clickHandler(piece);
    }
};

/**
 * Enhanced piece click handler that works with horizontal overlapping
 * @param {Event} event - The click event
 * @param {Function} clickHandler - The function to call when a piece is clicked
 */
window.handlePieceClickWithOverlapping = (event, clickHandler) => {
    const piece = event.target.closest('.ludo-piece');
    if (!piece) return;
    
    // Prevent event bubbling to avoid multiple clicks
    event.stopPropagation();
    
    // Add visual feedback
    piece.classList.add('selected');
    setTimeout(() => piece.classList.remove('selected'), 300);
    
    // Call the click handler with the piece
    if (clickHandler && typeof clickHandler === 'function') {
        clickHandler(piece);
    }
};

/**
 * Moves a piece's DOM element with proper horizontal overlapping logic.
 * Only applies stacking when pieces are actually on the same cell (safe points or same-colored pieces).
 * @param {Object} pieceState - The state object of the piece being moved.
 * @param {number} targetCellIndex - The index of the cell to move the piece to.
 * @param {boolean} isFinalDestination - Whether this is the final destination (true) or just a temporary step during animation (false).
 */
window.movePieceDOM = (pieceState, targetCellIndex, isFinalDestination = true) => {
    const pieceDomElement = pieceState.domElement;
    const currentHolder = pieceDomElement.parentElement;
    const targetCell = window.cells[targetCellIndex];

    if (!targetCell || pieceState.currentPos === targetCellIndex) {
        return;
    }

    // Remove piece from current position
    pieceDomElement.remove();

    // Update horizontal overlapping in the old holder if it has pieces left
    if (currentHolder && currentHolder.querySelectorAll('.ludo-piece').length > 0) {
        updatePiecesInCell(currentHolder);
    }

    // Clean up empty temp holders
    if (currentHolder && currentHolder.children.length === 0 && currentHolder.classList.contains('temp-holder')) {
        currentHolder.remove();
    }

    // Find or create target holder
    let targetHolder = targetCell.querySelector('.holder');
    if (!targetHolder) {
        targetHolder = document.createElement('div');
        targetHolder.className = 'holder temp-holder';
        targetCell.appendChild(targetHolder);
    }

    // Add piece to target holder (append to maintain arrival order)
    targetHolder.appendChild(pieceDomElement);
    pieceState.currentPos = targetCellIndex;

    // Only apply stacking logic if this is the final destination
    if (isFinalDestination) {
        // Check if we should apply stacking (only for safe points or when multiple pieces are on the same cell)
        const piecesInTargetCell = targetHolder.querySelectorAll('.ludo-piece');
        const shouldApplyStacking = piecesInTargetCell.length > 1;
        
        if (shouldApplyStacking) {
            // Only apply stacking if there are multiple pieces on the same cell
            updatePiecesInCell(targetHolder);
        } else {
            // Single piece - just center it without stacking
            pieceDomElement.style.left = '50%';
            pieceDomElement.style.top = '50%';
            pieceDomElement.style.transform = 'translate(-50%, -50%)';
            pieceDomElement.style.zIndex = 100;
        }
    } else {
        // During animation - just center the piece without any stacking logic
        pieceDomElement.style.left = '50%';
        pieceDomElement.style.top = '50%';
        pieceDomElement.style.transform = 'translate(-50%, -50%)';
        pieceDomElement.style.zIndex = 100;
    }
};

/**
 * Removes stacking from a specific cell when pieces leave
 * @param {number} cellIndex - The index of the cell to update
 */
window.removeStackingFromCell = (cellIndex) => {
    if (!window.cells || !window.cells[cellIndex]) {
        console.error('❌ Cell not available for removing stacking');
        return;
    }
    
    const cell = window.cells[cellIndex];
    const holder = cell.querySelector('.holder');
    
    if (holder) {
        const pieces = holder.querySelectorAll('.ludo-piece');
        console.log(`🔄 Removing stacking from cell ${cellIndex} with ${pieces.length} pieces`);
        
        if (pieces.length === 1) {
            // Single piece - center it and remove stacking
            const piece = pieces[0];
            piece.style.left = '50%';
            piece.style.top = '50%';
            piece.style.transform = 'translate(-50%, -50%)';
            piece.style.zIndex = 100;
            piece.classList.remove('stacked', 'stacking');
            console.log(`🎯 Centered single piece in cell ${cellIndex}`);
        } else if (pieces.length > 1) {
            // Multiple pieces - update stacking
            updatePiecesInCell(holder);
        }
    }
};

/**
 * Updates stacking for all cells on the board
 * Useful after major game state changes
 */
window.updateAllStacking = () => {
    if (!window.cells) {
        console.error('❌ window.cells not available for updateAllStacking');
        return;
    }
    
    window.cells.forEach((cell, index) => {
        const holder = cell.querySelector('.holder');
        if (holder && holder.querySelectorAll('.ludo-piece').length > 1) {
            console.log(`🔄 Updating stacking for cell ${index} with ${holder.querySelectorAll('.ludo-piece').length} pieces`);
            updatePiecesInCell(holder);
        }
    });
};

/**
 * Marks eligible pieces with visual indicator (works with horizontal overlapping)
 * @param {Array} eligiblePieces - Array of piece states that are eligible to move
 */
window.markEligiblePieces = (eligiblePieces) => {
    // First, clear all eligible markings
    window.onlineGameState.allPieces.forEach(piece => {
        piece.classList.remove('eligible', 'highlight-eligible');
        piece.style.cursor = '';
    });

    // Mark the eligible pieces
    eligiblePieces.forEach(pieceState => {
        if (pieceState && pieceState.domElement) {
            pieceState.domElement.classList.add('eligible');
            pieceState.domElement.style.cursor = 'pointer';
            
            // Ensure eligible pieces are easily clickable
            pieceState.domElement.style.pointerEvents = 'auto';
        }
    });
};

/**
 * Clears all eligible piece markings
 */
window.clearEligibleMarkings = () => {
    window.onlineGameState.allPieces.forEach(piece => {
        piece.classList.remove('eligible', 'highlight-eligible');
        piece.style.cursor = '';
    });
};

window.initializeOnlineBoard = (gameState) => {
    console.log("Initializing online board with state:", gameState);
    
    try {
        // Clear existing pieces
        window.onlineGameState.allPieces.forEach(piece => {
            if (piece && piece.parentNode) {
                piece.remove();
            }
        });
        window.onlineGameState.allPieces = [];
        window.onlineGameState.playerPieces = [[], [], [], []];
        window.playerPieces = [[], [], [], []]; // Initialize the global playerPieces array
        window.onlineGameState.activePlayers.clear();

        // Clear temporary holders
        document.querySelectorAll('.holder.temp-holder').forEach(holder => {
            if (holder && holder.parentNode) {
                holder.remove();
            }
        });
        document.querySelectorAll('.player-yard-name').forEach(nameDiv => {
            if (nameDiv && nameDiv.parentNode) {
                nameDiv.remove();
            }
        });

        // Draw yards for all players
        drawYard(0, 0, "red");
        drawYard(0, 9, "green");
        drawYard(9, 9, "yellow");
        drawYard(9, 0, "blue");

        // Initialize pieces for active players
        gameState.players.forEach(player => {
            const color = player.color;
            window.onlineGameState.activePlayers.add(color);
            
            const yardPositions = GAME_CONSTANTS.YARD_POSITIONS[color];
            yardPositions.forEach((pos, index) => {
                const piece = placeHolderWithPiece(pos[0], pos[1], color, `${color}-piece-${index + 1}`);
                window.onlineGameState.allPieces.push(piece);
            });
        });

        // Draw the game path
        GAME_CONSTANTS.PATH_COORDS.forEach(([r, c]) => {
            const cell = cells[getIndex(r, c)];
            if (cell) {
                cell.classList.add("path");
            }
        });

        // Set up diagonal splits and special cells
        setupSpecialCells();

        // Initialize piece states with both references
        window.onlineGameState.allPieces.forEach(pieceElement => {
            const pieceId = pieceElement.dataset.pieceId;
            const color = pieceElement.classList[1];
            const index = parseInt(pieceId.split('-')[2]) - 1;
            
            const pieceState = {
                id: pieceId,
                domElement: pieceElement,
                color: color,
                index: index,
                currentPos: getIndex(GAME_CONSTANTS.YARD_POSITIONS[color][index][0], GAME_CONSTANTS.YARD_POSITIONS[color][index][1]),
                currentPathStep: -1,
                pathStartIndex: GAME_CONSTANTS.UNIVERSAL_PATH_START_INDICES[color],
                inYard: true,
                isHome: false
            };
            
            const colorIndex = GAME_CONSTANTS.COLOR_MAP[color];
            window.onlineGameState.playerPieces[colorIndex].push(pieceState);
            window.playerPieces[colorIndex].push(pieceState); // Add to global playerPieces array
        });

        // Add player names to yards
        addPlayerNames(gameState.players);

        console.log("Online board initialization complete");
    } catch (error) {
        console.error("Error initializing online board:", error);
        console.error("Error details:", error.stack);
        throw error; // Re-throw to be handled by caller
    }
};

function setupSpecialCells() {
    function setSplitDiagonal(r, c, classes) { 
        cells[getIndex(r, c)].classList.add("split-diagonal", ...classes); 
    }
    function setSplitDiagonalAlt(r, c, classes) { 
        cells[getIndex(r, c)].classList.add("split-diagonal-alt", ...classes); 
    }

    // Set up diagonal splits
    setSplitDiagonalAlt(6, 6, ["green-upper", "red-lower"]);
    setSplitDiagonal(6, 8, ["green-upper", "yellow-lower"]);
    setSplitDiagonal(8, 6, ["red-upper", "blue-lower"]);
    setSplitDiagonalAlt(8, 8, ["yellow-upper", "blue-lower"]);

    // Set up colored paths
    cells[getIndex(6, 7)].style.backgroundColor = "green";
    cells[getIndex(6, 7)].classList.add("path");
    cells[getIndex(7, 6)].style.backgroundColor = "red";
    cells[getIndex(7, 6)].classList.add("path");
    cells[getIndex(7, 8)].style.backgroundColor = "rgb(225, 225, 6)";
    cells[getIndex(7, 8)].classList.add("path");
    cells[getIndex(8, 7)].style.backgroundColor = "#3498db";
    cells[getIndex(8, 7)].classList.add("path");

    // Set up center
    setFourTriangles(7, 7);

    // Set up home paths
    for (let r = 8; r <= 13; r++) { cells[getIndex(r, 7)].style.backgroundColor = "blue"; cells[getIndex(r, 7)].classList.remove("path"); }
    for (let c = 1; c <= 5; c++) { cells[getIndex(7, c)].style.backgroundColor = "red"; cells[getIndex(7, c)].classList.remove("path"); }
    for (let c = 9; c <= 13; c++) { cells[getIndex(7, c)].style.backgroundColor = "rgb(225, 225, 6)"; cells[getIndex(7, c)].classList.remove("path"); }
    for (let r = 1; r <= 5; r++) { cells[getIndex(r, 7)].style.backgroundColor = "green"; cells[getIndex(r, 7)].classList.remove("path"); }

    // Set up safe points
    cells[getIndex(6, 1)].style.backgroundColor = "red"; cells[getIndex(6, 1)].classList.add("safe-point");
    cells[getIndex(13, 6)].style.backgroundColor = "blue"; cells[getIndex(13, 6)].classList.add("safe-point");
    cells[getIndex(8, 13)].style.backgroundColor = "rgb(225, 225, 6)"; cells[getIndex(8, 13)].classList.add("safe-point");
    cells[getIndex(1, 8)].style.backgroundColor = "green"; cells[getIndex(1, 8)].classList.add("safe-point");

    // Set up hollow safe points
    [[8, 2], [12, 8], [6, 12], [2, 6]].forEach(([r, c]) => {
        cells[getIndex(r, c)].classList.add("hollow-safe-point");
    });
}

function setFourTriangles(r, c) {
    const cell = cells[getIndex(r, c)];
    cell.classList.add("four-triangle");
    ['top', 'bottom', 'left', 'right'].forEach(className => {
        const div = document.createElement("div");
        div.className = className;
        cell.appendChild(div);
    });
}

function initializePieceStates() {
    window.onlineGameState.allPieces.forEach(pieceElement => {
        const pieceId = pieceElement.dataset.pieceId;
        const color = pieceElement.classList[1];
        const index = parseInt(pieceId.split('-')[2]) - 1;
        
        const pieceState = {
            id: pieceId,
            domElement: pieceElement,
            color: color,
            index: index,
            currentPos: getIndex(GAME_CONSTANTS.YARD_POSITIONS[color][index][0], GAME_CONSTANTS.YARD_POSITIONS[color][index][1]),
            currentPathStep: -1,
            pathStartIndex: GAME_CONSTANTS.UNIVERSAL_PATH_START_INDICES[color],
            inYard: true,
            isHome: false
        };
        
        window.onlineGameState.playerPieces[GAME_CONSTANTS.COLOR_MAP[color]].push(pieceState);
    });
}

function addPlayerNames(players) {
    const yardNamePositions = {
        red: { r: 2, c: 2 },
        green: { r: 2, c: 11 },
        yellow: { r: 11, c: 11 },
        blue: { r: 11, c: 2 }
    };
    const cellSize = 48;

    players.forEach(player => {
        const color = player.color;
        const name = player.name;
        const yardPos = yardNamePositions[color];

        if (yardPos) {
            const nameDiv = document.createElement('div');
            nameDiv.classList.add('player-yard-name', color);
            nameDiv.textContent = name;
            
            let topOffset = 0, leftOffset = 0;
            if (color === 'red') { topOffset = 0; leftOffset = 0; }
            else if (color === 'green') { topOffset = 0; leftOffset = 9 * cellSize; }
            else if (color === 'yellow') { topOffset = 9 * cellSize; leftOffset = 9 * cellSize; }
            else if (color === 'blue') { topOffset = 9 * cellSize; leftOffset = 0; }
            
            nameDiv.style.top = `${topOffset}px`;
            nameDiv.style.left = `${leftOffset}px`;
            nameDiv.style.width = `${6 * cellSize}px`;
            nameDiv.style.height = `${6 * cellSize}px`;
            board.appendChild(nameDiv);
        }
    });
}

// Export necessary functions and constants
window.onlineBoardSetup = {
    initializeBoard: window.initializeOnlineBoard,
    movePiece: window.movePieceDOM,
    constants: GAME_CONSTANTS,
    gameState: window.onlineGameState
};
