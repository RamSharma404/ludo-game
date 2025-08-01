/**
 * Checks if a given cell index corresponds to a safe point on the board.
 * Safe points prevent pieces from being captured.
 * @param {number} cellIndex - The index of the cell to check.
 * @returns {boolean} True if the cell is a safe point, false otherwise.
 */
function isSafePoint(cellIndex) {
    // Rely on global window properties for these constants/functions
    if (!window.pathCoords || !window.getIndex || !window.homePathCoords || !window.homeCellIndices ||
        !window.coloredSafePointCoords || !window.hollowSafePointCoords || !window.boardSize) {
        console.error('Required globals are undefined in isSafePoint. Ensure boardSetup.js is loaded first.');
        return false;
    }

    // Helper to get coordinates from cellIndex
    const getCoordsFromIndex = (idx) => [Math.floor(idx / window.boardSize), idx % window.boardSize];

    const cellCoords = getCoordsFromIndex(cellIndex);

    // Check against colored safe points (start points)
    if (window.coloredSafePointCoords.some(sc => sc[0] === cellCoords[0] && sc[1] === cellCoords[1])) {
        return true;
    }

    // Check against hollow safe points
    if (window.hollowSafePointCoords.some(sc => sc[0] === cellCoords[0] && sc[1] === cellCoords[1])) {
        return true;
    }

    return false;
}

// Expose isSafePoint globally for pieceMovement.js to use
window.isSafePoint = isSafePoint;

/**
 * Animates a captured piece back to its starting position in the yard.
 * @param {Object} pieceState - The state object of the piece to animate.
 * @param {number} yardCellIndex - The target cell index in the yard.
 * @param {Function} callback - Callback function to execute after animation completes.
 */
function animatePieceToYard(pieceState, yardCellIndex, callback) {
    const pieceElement = pieceState.domElement;
    if (pieceState.inYard || pieceState.isHome) {
        // If the piece is already in yard or home, just move its DOM and call back
        window.movePieceDOM(pieceState, yardCellIndex);
        callback();
        return;
    }

    const pieceColor = pieceState.color;
    const pathStartIndex = window.universalPathStartIndices[pieceColor];
    const steps = [];

    let currentStep = pieceState.currentPathStep;

    // Build the reverse path to yard
    if (currentStep >= window.totalUniversalSteps) {
        // If piece is on home path, reverse through home path first
        const homeSteps = currentStep - window.totalUniversalSteps;
        for (let i = homeSteps; i >= 0; i--) {
            steps.push(window.homePathCoords[pieceColor][i]);
        }
        // Then move to the entrance of the main path
        const entranceIndex = (pathStartIndex + window.totalUniversalSteps - 1) % window.pathCoords.length;
        steps.push(window.getIndex(...window.pathCoords[entranceIndex]));
        currentStep = window.totalUniversalSteps - 1; // Set currentStep to the last universal path step
    }

    // Reverse through the universal path
    for (let i = currentStep; i >= 0; i--) {
        const wrapIndex = (pathStartIndex + i) % window.pathCoords.length;
        steps.push(window.getIndex(...window.pathCoords[wrapIndex]));
    }

    // Finally, add the yard cell as the last step
    steps.push(yardCellIndex);

    // Animation setup
    const durationPerStep = 150; // Duration per step in ms
    const totalSteps = steps.length;
    const totalDuration = durationPerStep * totalSteps;
    let startTime = null;

    pieceElement.classList.add("moving"); // Add a 'moving' class for CSS transitions

    /**
     * Animation loop for moving the piece step by step.
     * @param {DOMHighResTimeStamp} timestamp - The current time provided by requestAnimationFrame.
     */
    function animate(timestamp) {
        if (!startTime) startTime = timestamp;
        const elapsed = timestamp - startTime;

        // Calculate current step and progress within the step
        const progress = Math.min(elapsed / totalDuration, 1);
        const currentStepIndex = Math.floor(progress * (totalSteps - 1));
        
        // Move to the current step or interpolate if needed
        if (currentStepIndex < steps.length) {
            window.movePieceDOM(pieceState, steps[currentStepIndex]);
        }

        if (elapsed < totalDuration) {
            requestAnimationFrame(animate);
        } else {
            // Ensure final position is set and cleanup
            window.movePieceDOM(pieceState, steps[steps.length - 1]);
            pieceElement.classList.remove("moving");
            pieceState.inYard = true;
            pieceState.isHome = false;
            pieceState.currentPathStep = -1; // Reset path step for yard pieces
            callback(); // Call the callback once animation is complete
        }
    }

    requestAnimationFrame(animate);
}

/**
 * Handles the logic for capturing opponent pieces at a target cell.
 * @param {Object} movingPiece - The piece that just moved.
 * @param {number} targetCellIndex - The index of the cell where the moving piece landed.
 * @param {number} rolledNumber - The number rolled on the dice (unused but kept for signature).
 * @param {Function} callback - Callback function to indicate if a capture occurred.
 */
window.handlePieceCapture = (movingPiece, targetCellIndex, rolledNumber, callback) => {
    console.log(`🎯 handlePieceCapture called. Moving piece: ${movingPiece.id}, Target Cell: ${targetCellIndex}`);

    // No capture if target is a safe point or the moving piece is going home
    if (window.isSafePoint(targetCellIndex) || (movingPiece.currentPathStep !== -1 && movingPiece.currentPathStep >= window.totalUniversalSteps)) {
        console.log('🎯 No capture: Target is safe point or piece is going home.');
        callback(false); // No capture occurred
        return;
    }

    const targetCell = window.cells[targetCellIndex];
    const piecesInCell = targetCell.querySelectorAll('.ludo-piece');
    // Filter for opponent pieces that are not in their yard and not home
    const opponentPieces = Array.from(piecesInCell)
        .map(pieceEl => window.playerPieces.flat().find(p => p.domElement === pieceEl))
        .filter(piece => piece && piece.color !== movingPiece.color && !piece.inYard && !piece.isHome);

    if (opponentPieces.length === 0) {
        console.log('🎯 No opponent pieces to capture at target cell.');
        callback(false); // No capture occurred
        return;
    }

    console.log(`🎯 Found opponent pieces to capture:`, opponentPieces.map(p => p.id));

    let animationsCompleted = 0;
    const totalAnimations = opponentPieces.length;

    // Animate each captured piece back to its yard
    opponentPieces.forEach(piece => {
        const yardPositions = window.ludoYardPositions[piece.color];
        const pieceIndex = parseInt(piece.id.split('-')[2]) - 1; // Extract index from piece ID (e.g., 'piece-red-1' -> 0)
        const yardCoords = yardPositions[pieceIndex];
        const yardCellIndex = window.getIndex(yardCoords[0], yardCoords[1]);

        animatePieceToYard(piece, yardCellIndex, () => {
            animationsCompleted++;
            if (animationsCompleted === totalAnimations) {
                console.log('🎯 All captured pieces animated back to yard.');
                // Fix any pieces that might be in wrong holders
                if (typeof window.fixYardPiecePositions === 'function') {
                    window.fixYardPiecePositions();
                }
                callback(true); // Indicate that capture occurred
            }
        });
    });
};

/**
 * Fixes pieces that are in wrong holders (temp-holders instead of yard-holders)
 * This should be called after capture animations complete
 */
window.fixYardPiecePositions = () => {
    console.log('🔧 Fixing yard piece positions...');
    
    // Check all pieces that should be in yard
    window.playerPieces.flat().forEach(piece => {
        if (piece.inYard && piece.domElement) {
            const pieceColor = piece.color;
            const pieceIndex = parseInt(piece.id.split('-')[2]) - 1;
            const yardCoords = window.ludoYardPositions[pieceColor][pieceIndex];
            const yardIndex = window.getIndex(yardCoords[0], yardCoords[1]);
            const parentCell = window.cells[yardIndex];
            
            // Check if piece is in the correct yard holder
            const correctHolder = parentCell.querySelector(`.yard-holder.${pieceColor}[data-holder-id="${pieceColor}-holder-${pieceIndex + 1}"]`);
            const currentHolder = piece.domElement.parentElement;
            const isInWrongHolder = currentHolder && !currentHolder.classList.contains('yard-holder');
            
            if (isInWrongHolder && correctHolder) {
                console.log(`🔧 Moving piece ${piece.id} to correct yard holder`);
                correctHolder.appendChild(piece.domElement);
                piece.currentPos = yardIndex;
            }
        }
    });
};
