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

// Global state variables
window.allPieces = [];
window.playerPieces = [[], [], [], []];
window.ludoYardPositions = {
    red: [[2, 2], [2, 3], [3, 2], [3, 3]],
    green: [[2, 11], [2, 12], [3, 11], [3, 12]],
    yellow: [[11, 11], [11, 12], [12, 11], [12, 12]],
    blue: [[11, 2], [11, 3], [12, 2], [12, 3]],
};
window.colorMap = { red: 0, green: 1, yellow: 2, blue: 3 };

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
        // Single piece stays centered - remove any stacking styles
        console.log(`🎯 Centering single piece, removing stacking styles`);
        pieces[0].style.left = '50%';
        pieces[0].style.top = '50%';
        pieces[0].style.transform = 'translate(-50%, -50%)';
        pieces[0].style.zIndex = 100;
        // Remove any stacking-related classes
        pieces[0].classList.remove('stacked', 'stacking');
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
        console.log(`🔄 Updating stacking for old holder with ${currentHolder.querySelectorAll('.ludo-piece').length} pieces remaining`);
        updatePiecesInCell(currentHolder);
    } else if (currentHolder && currentHolder.querySelectorAll('.ludo-piece').length === 0) {
        // If no pieces left, clean up the holder
        console.log(`🧹 Cleaning up empty holder`);
        currentHolder.remove();
    }

    // Clean up empty temp holders
    if (currentHolder && currentHolder.children.length === 0 && currentHolder.classList.contains('temp-holder')) {
        currentHolder.remove();
    }

    // Find or create target holder
    let targetHolder = targetCell.querySelector('.holder');
    
    // Special handling for yard pieces - try to find the correct yard holder
    if (pieceState.inYard || pieceState.isHome === false) {
        const pieceColor = pieceState.color;
        const pieceIndex = parseInt(pieceState.id.split('-')[2]) - 1; // Extract index from piece ID
        const correctYardHolder = targetCell.querySelector(`.yard-holder.${pieceColor}[data-holder-id="${pieceColor}-holder-${pieceIndex + 1}"]`);
        
        if (correctYardHolder) {
            targetHolder = correctYardHolder;
        }
    }
    
    // If no holder found, create a temp holder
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
    window.allPieces.forEach(piece => {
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
    window.allPieces.forEach(piece => {
        piece.classList.remove('eligible', 'highlight-eligible');
        piece.style.cursor = '';
    });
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

// --- The rest of the file is unchanged ---

window.initializeBoard = (playersConfig) => {
    console.log("Initializing board...");
    window.allPieces.forEach(piece => piece.remove());
    window.allPieces = [];
    window.playerPieces = [[], [], [], []];

    document.querySelectorAll('.holder.temp-holder').forEach(holder => holder.remove());
    document.querySelectorAll('.player-yard-name').forEach(nameDiv => nameDiv.remove());

    drawYard(0, 0, "red");
    drawYard(0, 9, "green");
    drawYard(9, 9, "yellow");
    drawYard(9, 0, "blue");

    playersConfig.forEach(player => {
        const color = player.color;
        const yardPositions = window.ludoYardPositions[color];
        yardPositions.forEach((pos, index) => {
            const piece = placeHolderWithPiece(pos[0], pos[1], color, `${color}-piece-${index + 1}`);
            window.allPieces.push(piece);
        });
    });

    const pathCoords = [
        [6, 0], [6, 1], [6, 2], [6, 3], [6, 4], [6, 5],
        [5, 6], [4, 6], [3, 6], [2, 6], [1, 6],
        [0, 6], [0, 7], [0, 8], [1, 8], [2, 8], [3, 8], [4, 8], [5, 8],
        [6, 9], [6, 10], [6, 11], [6, 12], [6, 13], [6, 14], [7, 14],
        [8, 14], [8, 13], [8, 12], [8, 11], [8, 10], [8, 9],
        [9, 8], [10, 8], [11, 8], [12, 8], [13, 8], [14, 8], [14, 7],
        [14, 6], [13, 6], [12, 6], [11, 6], [10, 6], [9, 6],
        [8, 5], [8, 4], [8, 3], [8, 2], [8, 1], [8, 0], [7, 0]
    ];

    pathCoords.forEach(([r, c]) => {
        cells[getIndex(r, c)].classList.add("path");
    });
    
    function setSplitDiagonal(r, c, classes) { cells[getIndex(r, c)].classList.add("split-diagonal", ...classes); }
    function setSplitDiagonalAlt(r, c, classes) { cells[getIndex(r, c)].classList.add("split-diagonal-alt", ...classes); }

    setSplitDiagonalAlt(6, 6, ["green-upper", "red-lower"]);
    cells[getIndex(6, 7)].style.backgroundColor = "green";
    cells[getIndex(6, 7)].classList.add("path");
    setSplitDiagonal(6, 8, ["green-upper", "yellow-lower"]);
    cells[getIndex(7, 6)].style.backgroundColor = "red";
    cells[getIndex(7, 6)].classList.add("path");
    cells[getIndex(7, 8)].style.backgroundColor = "rgb(225, 225, 6)";
    cells[getIndex(7, 8)].classList.add("path");
    setSplitDiagonal(8, 6, ["red-upper", "blue-lower"]);
    cells[getIndex(8, 7)].style.backgroundColor = "#3498db";
    cells[getIndex(8, 7)].classList.add("path");
    setSplitDiagonalAlt(8, 8, ["yellow-upper", "blue-lower"]);

    function setFourTriangles(r, c) {
        const cell = cells[getIndex(r, c)];
        cell.classList.add("four-triangle");
        const top = document.createElement("div");
        const bottom = document.createElement("div");
        const left = document.createElement("div");
        const right = document.createElement("div");
        top.className = "top"; bottom.className = "bottom";
        left.className = "left"; right.className = "right";
        cell.appendChild(top); cell.appendChild(bottom);
        cell.appendChild(left); cell.appendChild(right);
    }
    setFourTriangles(7, 7);

    for (let r = 8; r <= 13; r++) { cells[getIndex(r, 7)].style.backgroundColor = "blue"; cells[getIndex(r, 7)].classList.remove("path"); }
    for (let c = 1; c <= 5; c++) { cells[getIndex(7, c)].style.backgroundColor = "red"; cells[getIndex(7, c)].classList.remove("path"); }
    for (let c = 9; c <= 13; c++) { cells[getIndex(7, c)].style.backgroundColor = "rgb(225, 225, 6)"; cells[getIndex(7, c)].classList.remove("path"); }
    for (let r = 1; r <= 5; r++) { cells[getIndex(r, 7)].style.backgroundColor = "green"; cells[getIndex(r, 7)].classList.remove("path"); }

    cells[getIndex(6, 1)].style.backgroundColor = "red"; cells[getIndex(6, 1)].classList.add("safe-point");
    cells[getIndex(13, 6)].style.backgroundColor = "blue"; cells[getIndex(13, 6)].classList.add("safe-point");
    cells[getIndex(8, 13)].style.backgroundColor = "rgb(225, 225, 6)"; cells[getIndex(8, 13)].classList.add("safe-point");
    cells[getIndex(1, 8)].style.backgroundColor = "green"; cells[getIndex(1, 8)].classList.add("safe-point");
    
    const hollowSafePoints = [[8, 2], [12, 8], [6, 12], [2, 6]];
    hollowSafePoints.forEach(([r, c]) => { cells[getIndex(r, c)].classList.add("hollow-safe-point"); });

    window.pathCoords = pathCoords;
    window.universalPathStartIndices = { red: 1, green: 14, yellow: 27, blue: 40 };
    window.homePathCoords = {
        red: Array.from({length: 6}, (_, i) => getIndex(7, 1 + i)),
        green: Array.from({length: 6}, (_, i) => getIndex(1 + i, 7)),
        yellow: Array.from({length: 6}, (_, i) => getIndex(7, 13 - i)),
        blue: Array.from({length: 6}, (_, i) => getIndex(13 - i, 7)),
    };
    window.homeCellIndices = { red: getIndex(7, 6), green: getIndex(6, 7), yellow: getIndex(7, 8), blue: getIndex(8, 7) };
    window.yardCells = {
        red: [getIndex(2,2), getIndex(2,3), getIndex(3,2), getIndex(3,3)],
        green: [getIndex(2,11), getIndex(2,12), getIndex(3,11), getIndex(3,12)],
        yellow: [getIndex(11,11), getIndex(11,12), getIndex(12,11), getIndex(12,12)],
        blue: [getIndex(11,2), getIndex(11,3), getIndex(12,2), getIndex(12,3)]
    };
    window.coloredSafePointCoords = [[6, 1], [1, 8], [8, 13], [13, 6]];
    window.hollowSafePointCoords = hollowSafePoints;

    window.allPieces.forEach(pieceElement => {
        const pieceId = pieceElement.dataset.pieceId;
        const color = pieceElement.classList[1];
        const index = parseInt(pieceId.split('-')[2]) - 1;
        const pieceState = {
            id: pieceId,
            domElement: pieceElement,
            color: color,
            index: index,
            currentPos: window.getIndex(window.ludoYardPositions[color][index][0], window.ludoYardPositions[color][index][1]),
            currentPathStep: -1,
            pathStartIndex: window.universalPathStartIndices[color],
            inYard: true,
            isHome: false,
        };
        console.log(`🏠 Creating piece state for ${color}:`, {
            id: pieceState.id,
            color: pieceState.color,
            inYard: pieceState.inYard,
            isHome: pieceState.isHome,
            hasDomElement: !!pieceState.domElement
        });
        window.playerPieces[window.colorMap[color]].push(pieceState);
    });

    console.log("🏠 Final playerPieces structure:", window.playerPieces.map((colorPieces, index) => ({
        colorIndex: index,
        pieceCount: colorPieces.length,
        yardPieces: colorPieces.filter(p => p.inYard).length,
        pieces: colorPieces.map(p => ({ id: p.id, inYard: p.inYard, isHome: p.isHome }))
    })));

    const yardNamePositions = {
        red: { r: 2, c: 2 },
        green: { r: 2, c: 11 },
        yellow: { r: 11, c: 11 },
        blue: { r: 11, c: 2 }
    };
    const cellSize = 48;

    playersConfig.forEach(player => {
        const color = player.color;
        const name = player.name;
        const yardPos = yardNamePositions[color];

        if (yardPos) {
            const nameDiv = document.createElement('div');
            nameDiv.classList.add('player-yard-name', color);
            nameDiv.textContent = name;
            let topOffset, leftOffset;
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

    console.log("Board initialization complete.");
};

window.addEventListener('message', (event) => {
    if (event.data && typeof event.data.rolledNumber === 'number') {
        const rolledNumber = event.data.rolledNumber;
        const senderIframe = Array.from(document.querySelectorAll('.dice-frame')).find(
            iframe => iframe.contentWindow === event.source
        );
        if (senderIframe) {
            const playerColor = senderIframe.dataset.playerColor;
            if (window.gameManager && typeof window.gameManager.receiveDiceRoll === 'function') {
                window.gameManager.receiveDiceRoll(rolledNumber, playerColor);
            }
        }
    }
});