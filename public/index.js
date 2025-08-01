document.addEventListener('DOMContentLoaded', () => {
    const createRoomBtn = document.getElementById('create-room-btn');
    const joinRoomBtn = document.getElementById('join-room-btn');
    const localBtn = document.getElementById('local-btn');
    const localConfig = document.getElementById('local-config');
    const numPlayersSelect = document.getElementById('num-players');
    const playerConfigDiv = document.getElementById('player-config');
    const startGameBtn = document.getElementById('start-game-btn');
    const backBtn = document.getElementById('back-btn');

    const availableColors = ['red', 'green', 'yellow', 'blue'];
    const oppositeColors = {
        red: 'yellow',
        yellow: 'red',
        blue: 'green',
        green: 'blue'
    };

    let selectedColors = [];

    // Show local mode configuration
    localBtn.addEventListener('click', () => {
        localConfig.classList.remove('hidden');
        createRoomBtn.parentElement.classList.add('hidden');
        updatePlayerConfig();
    });

    // Go back to mode selection
    backBtn.addEventListener('click', () => {
        localConfig.classList.add('hidden');
        createRoomBtn.parentElement.classList.remove('hidden');
        playerConfigDiv.innerHTML = '';
        startGameBtn.disabled = true;
    });

    // Update player input fields based on number of players
    numPlayersSelect.addEventListener('change', updatePlayerConfig);

    function updatePlayerConfig() {
        const numPlayers = parseInt(numPlayersSelect.value);
        playerConfigDiv.innerHTML = '';
        selectedColors = []; // Reset selected colors

        // Default colors: opposite for 2 players, sequential for 3 or 4
        const defaultColors = numPlayers === 2 ? ['red', 'yellow'] :
                             numPlayers === 3 ? ['red', 'green', 'yellow'] :
                             ['red', 'green', 'yellow', 'blue'];

        // Initialize selectedColors with defaults
        selectedColors = [...defaultColors];

        for (let i = 0; i < numPlayers; i++) {
            const playerDiv = document.createElement('div');
            playerDiv.className = 'player-input';
            playerDiv.innerHTML = `
                <label>Player ${i + 1} Name:</label>
                <input type="text" id="player-${i}-name" placeholder="Enter name" value="Player ${i + 1}" />
                <label>Color:</label>
                <select id="player-${i}-color">
                    <option value="">Select color</option>
                    ${availableColors.map(color => `<option value="${color}" ${color === defaultColors[i] ? 'selected' : ''}>${color.charAt(0).toUpperCase() + color.slice(1)}</option>`).join('')}
                </select>
            `;
            playerConfigDiv.appendChild(playerDiv);

            const colorSelect = playerDiv.querySelector(`#player-${i}-color`);
            // Disable player 2's color select for 2 players
            if (numPlayers === 2 && i === 1) {
                colorSelect.disabled = true;
            }

            colorSelect.addEventListener('change', (e) => {
                const selectedColor = e.target.value;
                if (selectedColor) {
                    if (selectedColors.includes(selectedColor) && selectedColor !== defaultColors[i]) {
                        alert('This color is already selected!');
                        e.target.value = defaultColors[i]; // Revert to default
                        return;
                    }
                    const prevColor = selectedColors[i];
                    if (prevColor) {
                        selectedColors = selectedColors.filter(c => c !== prevColor);
                    }
                    selectedColors[i] = selectedColor;

                    // For 2 players, auto-assign opposite color
                    if (numPlayers === 2 && i === 0) {
                        const player1Color = selectedColor;
                        const player2ColorSelect = document.getElementById('player-1-color');
                        player2ColorSelect.value = oppositeColors[player1Color] || '';
                        selectedColors[1] = oppositeColors[player1Color];
                        player2ColorSelect.disabled = true;
                    }
                } else {
                    selectedColors[i] = null;
                    if (numPlayers === 2 && i === 0) {
                        const player2ColorSelect = document.getElementById('player-1-color');
                        player2ColorSelect.disabled = false;
                        player2ColorSelect.value = '';
                        selectedColors[1] = null;
                    }
                }
                validateStartButton();
            });

            const nameInput = playerDiv.querySelector(`#player-${i}-name`);
            nameInput.addEventListener('input', validateStartButton);
        }

        validateStartButton();
    }

    function validateStartButton() {
        const numPlayers = parseInt(numPlayersSelect.value);
        const allNames = Array.from(playerConfigDiv.querySelectorAll('input[type="text"]'))
            .map(input => input.value.trim());
        const allColors = selectedColors.filter(c => c && c !== '');

        const isValid = allNames.length === numPlayers &&
                        allNames.every(name => name.length > 0) &&
                        allColors.length === numPlayers &&
                        new Set(allColors).size === allColors.length;

        console.log('Validation:', { allNames, allColors, isValid }); // Debug log
        startGameBtn.disabled = !isValid;
    }

    // Start the game with selected players
    startGameBtn.addEventListener('click', () => {
        console.log('🎮 Start Game button clicked'); // Debug log
        const numPlayers = parseInt(numPlayersSelect.value);
        const players = [];

        try {
            for (let i = 0; i < numPlayers; i++) {
                const name = document.getElementById(`player-${i}-name`).value.trim();
                const color = document.getElementById(`player-${i}-color`).value;
                if (!name || !color) {
                    console.error(`❌ Invalid input for player ${i + 1}: name=${name}, color=${color}`);
                    alert('Please ensure all players have a name and color.');
                    return;
                }
                players.push({ name, color });
            }

            const gameConfig = { numPlayers, players };
            console.log('✅ Game Config to store:', gameConfig); // Debug log

            // Store game configuration in localStorage (matching index.html)
            const configString = JSON.stringify(gameConfig);
            localStorage.setItem('ludoGameConfig', configString);
            console.log('✅ Config stored in localStorage');

            // Redirect to the game page
            console.log('🔄 Redirecting to ludo.html'); // Debug log
            window.location.href = 'ludo.html';
        } catch (error) {
            console.error('❌ Error starting game:', error);
            alert('An error occurred while starting the game. Please try again.');
        }
    });

    // Initialize with 2 players by default
    updatePlayerConfig();
});