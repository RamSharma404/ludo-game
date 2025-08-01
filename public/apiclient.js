class LudoAPIClient {
    constructor(baseURL = null) {
        if (baseURL) {
            this.baseURL = baseURL;
        } else {
            const protocol = window.location.protocol;
            const hostname = window.location.hostname;
            const port = window.location.port;
            
            if (hostname === 'localhost' || hostname === '127.0.0.1') {
                this.baseURL = `${protocol}//localhost:3000`;
            } else {
                // In production, use the same hostname and port as the frontend
                this.baseURL = `${protocol}//${hostname}${port ? ':' + port : ''}`;
            }
        }
        
        this.socket = null;
        this.currentRoom = null;
        this.currentPlayer = null;
        this.eventHandlers = new Map();
        this.isConnected = false;
        this.reconnectAttempts = 0;
        this.maxReconnectAttempts = 5;
        this.reconnectDelay = 2000;
        this.isReconnecting = false;
        
        console.log(`API Client initialized with baseURL: ${this.baseURL}`);
    }

    async initializeSocket() {
        return new Promise((resolve, reject) => {
            // Disconnect existing socket if any
            if (this.socket) {
                this.socket.disconnect();
            }

            // Load Socket.IO if not available
            if (typeof io === 'undefined') {
                const script = document.createElement('script');
                script.src = 'https://cdnjs.cloudflare.com/ajax/libs/socket.io/4.7.2/socket.io.js';
                script.onload = () => {
                    try {
                        this.createSocket();
                        resolve();
                    } catch (error) {
                        reject(error);
                    }
                };
                script.onerror = () => reject(new Error('Failed to load Socket.IO'));
                document.head.appendChild(script);
            } else {
                try {
                    this.createSocket();
                    resolve();
                } catch (error) {
                    reject(error);
                }
            }
        });
    }

    createSocket() {
        this.socket = io(this.baseURL, {
            transports: ['websocket', 'polling'],
            timeout: 20000,
            forceNew: true,
            autoConnect: true,
            reconnection: true,
            reconnectionAttempts: 5,
            reconnectionDelay: 2000
        });
        this.setupSocketListeners();
    }

    setupSocketListeners() {
        if (!this.socket) return;

        this.socket.on('connect', () => {
            console.log('Connected to server');
            this.isConnected = true;
            this.reconnectAttempts = 0;
            this.isReconnecting = false;
            this.emit('connected');
            
            // Only auto-rejoin if we were previously in a room and not already reconnecting
            if (this.currentRoom && this.currentPlayer && !this.isReconnecting && !this.socket.roomJoined) {
                console.log('Auto-rejoining room after connection...');
                this.connectToRoom();
            }
        });

        this.socket.on('disconnect', (reason) => {
            console.log('Disconnected from server:', reason);
            this.isConnected = false;
            this.socket.roomJoined = false; // Reset room joined flag
            this.emit('disconnected', { reason });
            
            // Only auto-reconnect for specific reasons and if not already reconnecting
            if (!this.isReconnecting && (reason === 'io server disconnect' || reason === 'transport close' || reason === 'transport error')) {
                this.attemptReconnect();
            }
        });

        this.socket.on('connect_error', (error) => {
            console.error('Connection error:', error);
            this.emit('connectionError', { error: error.message });
            this.attemptReconnect();
        });

        // Enhanced game event listeners
        this.socket.on('playerJoined', (data) => {
            console.log('Player joined event:', data);
            if (data.room) {
                this.currentRoom = data.room;
            }
            this.emit('playerJoined', data);
        });

        this.socket.on('playerLeft', (data) => {
            console.log('Player left event:', data);
            if (data.room) {
                this.currentRoom = data.room;
            }
            this.emit('playerLeft', data);
        });

        this.socket.on('playerReconnected', (data) => {
            console.log('Player reconnected event:', data);
            if (data.room) {
                this.currentRoom = data.room;
            }
            this.emit('playerReconnected', data);
        });

        this.socket.on('playerDisconnectedTemp', (data) => {
            console.log('Player temporarily disconnected:', data);
            this.emit('playerDisconnectedTemp', data);
        });

        this.socket.on('playerDisconnected', (data) => {
            console.log('Player permanently disconnected:', data);
            if (data.room) {
                this.currentRoom = data.room;
                
                // Update current player if host was transferred
                if (data.hostTransferred && this.currentPlayer) {
                    console.log('Host was transferred, checking if I am the new host...');
                    const myPlayerInRoom = data.room.players.find(p => p.id === this.currentPlayer.id);
                    if (myPlayerInRoom && data.room.creatorId === this.currentPlayer.id) {
                        console.log('I am now the host!');
                        this.emit('hostTransferred', { newHostId: this.currentPlayer.id });
                    }
                }
            }
            this.emit('playerDisconnected', data);
        });

        this.socket.on('gameStarted', (data) => {
            console.log('Game started event:', data);
            this.emit('gameStarted', data);
        });

        this.socket.on('diceRolled', (data) => {
            this.emit('diceRolled', data);
        });

        this.socket.on('pieceMoved', (data) => {
            this.emit('pieceMoved', data);
        });

        this.socket.on('roomJoined', (data) => {
            console.log('Room joined event:', data);
            if (data.room) {
                this.currentRoom = data.room;
                this.socket.roomJoined = true; // Set room joined flag
            }
            if (data.playerId && this.currentPlayer) {
                this.currentPlayer.id = data.playerId;
            }
            this.emit('roomJoined', data);
        });

        this.socket.on('roomSettingsUpdated', (data) => {
            console.log('Room settings updated:', data);
            if (data.room) {
                this.currentRoom = data.room;
            }
            this.emit('roomSettingsUpdated', data);
        });

        this.socket.on('error', (data) => {
            console.error('Socket error:', data);
            this.emit('error', data);
        });

        this.socket.on('gameError', (data) => {
            console.error('Game error:', data);
            this.emit('gameError', data);
        });
    }

    attemptReconnect() {
        if (this.isReconnecting || this.reconnectAttempts >= this.maxReconnectAttempts) {
            if (this.reconnectAttempts >= this.maxReconnectAttempts) {
                console.log('Max reconnection attempts reached');
                this.emit('reconnectionFailed');
                // Clear room joined state
                if (this.socket) {
                    this.socket.roomJoined = false;
                }
            }
            return;
        }

        this.isReconnecting = true;
        this.reconnectAttempts++;
        console.log(`Attempting reconnection ${this.reconnectAttempts}/${this.maxReconnectAttempts}`);

        const delay = Math.min(this.reconnectDelay * Math.pow(2, this.reconnectAttempts - 1), 10000);
        
        setTimeout(() => {
            if (!this.isConnected && this.socket) {
                console.log(`Reconnecting after ${delay}ms delay...`);
                this.socket.connect();
            }
            this.isReconnecting = false;
        }, delay);
    }

    // Event handling
    on(eventName, handler) {
        console.log(`Adding handler for event ${eventName}`);
        if (!this.eventHandlers.has(eventName)) {
            this.eventHandlers.set(eventName, []);
        }
        this.eventHandlers.get(eventName).push(handler);
    }

    off(eventName, handler) {
        console.log(`Removing handler for event ${eventName}`);
        if (!this.eventHandlers.has(eventName)) return;
        const handlers = this.eventHandlers.get(eventName);
        const index = handlers.indexOf(handler);
        if (index !== -1) {
            handlers.splice(index, 1);
        }
    }

    emit(eventName, data) {
        console.log(`Emitting event ${eventName}:`, data);
        const handlers = this.eventHandlers.get(eventName) || [];
        handlers.forEach(handler => {
            try {
                handler(data);
            } catch (error) {
                console.error(`Error in event handler for ${eventName}:`, error);
                // Don't rethrow - we want to continue executing other handlers
            }
        });
    }

    // HTTP request helper with better error handling
    async makeRequest(url, options = {}) {
        try {
            console.log('API Client: Making request to:', url, options);
            
            const response = await fetch(url, {
                ...options,
                headers: {
                    'Content-Type': 'application/json',
                    ...options.headers
                }
            });

            console.log('API Client: Response received - Status:', response.status, response.statusText);

            let responseData;
            try {
                responseData = await response.json();
                console.log('API Client: Parsed response data:', responseData);
            } catch (error) {
                console.error('API Client: Failed to parse JSON response:', error);
                throw new Error('Invalid JSON response from server');
            }

            if (!response.ok) {
                console.error('API Client: Request failed:', responseData);
                return {
                    success: false,
                    message: responseData.message || `HTTP ${response.status}: ${response.statusText}`,
                    status: response.status
                };
            }

            return responseData;
        } catch (error) {
            console.error('API Client: Request failed:', error);
            
            if (error.name === 'TypeError' && error.message.includes('fetch')) {
                return {
                    success: false,
                    message: 'Cannot connect to server. Please check if the server is running.'
                };
            }
            
            return {
                success: false,
                message: error.message || 'Request failed'
            };
        }
    }


    // Enhanced API methods
    async getRooms() {
        console.log('API Client: Fetching rooms list...');
        
        const result = await this.makeRequest(`${this.baseURL}/api/rooms`);
        
        console.log('API Client: Get rooms response:', result);
        
        if (!result.success) {
            console.error('API Client: Failed to get rooms:', result.message);
        } else {
            console.log(`API Client: Successfully retrieved ${result.rooms?.length || 0} rooms`);
        }
        
        return result;
    }

    async createRoom(playerName, isPrivate = false, maxPlayers = 4, autoStart = false, playerColor = null) {
        console.log('API Client: Creating room with params:', {
            playerName, isPrivate, maxPlayers, autoStart, playerColor
        });

        if (!playerName || !playerName.trim()) {
            return {
                success: false,
                message: 'Player name is required'
            };
        }

        if (!playerColor) {
            return {
                success: false,
                message: 'Player color is required'
            };
        }

        const requestData = {
            playerName: playerName.trim(),
            isPrivate: Boolean(isPrivate),
            maxPlayers: parseInt(maxPlayers) || 4,
            autoStart: Boolean(autoStart),
            playerColor: playerColor
        };

        console.log('API Client: Sending create room request:', requestData);

        const result = await this.makeRequest(`${this.baseURL}/api/rooms`, {
            method: 'POST',
            body: JSON.stringify(requestData)
        });

        console.log('API Client: Create room response:', result);

        if (result.success) {
            // Store player and room data
            this.currentPlayer = {
                id: result.playerId,
                name: playerName.trim(),
                color: playerColor
            };
            this.currentRoom = result.room;
            
            console.log('API Client: Stored player and room data:', {
                currentPlayer: this.currentPlayer,
                currentRoom: this.currentRoom
            });
            
            // Store in session for persistence
            try {
                sessionStorage.setItem('ludoCurrentPlayer', JSON.stringify(this.currentPlayer));
                sessionStorage.setItem('ludoCurrentRoom', JSON.stringify(this.currentRoom));
                console.log('API Client: Session data stored successfully');
            } catch (error) {
                console.error('API Client: Failed to store session data:', error);
            }
        } else {
            console.error('API Client: Room creation failed:', result);
        }

        return result;
    }

    async joinRoom(roomIdentifier, playerName, playerColor = null) {
        console.log('API Client: Joining room:', { roomIdentifier, playerName, playerColor });
        
        const url = `${this.baseURL}/api/rooms/${roomIdentifier}/join`;
        console.log('🎯 Making request to:', url);
        
        const result = await this.makeRequest(url, {
            method: 'POST',
            body: JSON.stringify({
                playerName,
                playerColor
            })
        });
        
        console.log('🎯 joinRoom response:', result);

        if (result.success) {
            console.log('API Client: Room joined successfully:', result);
            this.currentPlayer = {
                id: result.playerId,
                name: playerName,
                color: result.playerColor || playerColor
            };
            this.currentRoom = result.room;
            
            // Store in session for persistence
            sessionStorage.setItem('ludoCurrentPlayer', JSON.stringify(this.currentPlayer));
            sessionStorage.setItem('ludoCurrentRoom', JSON.stringify(this.currentRoom));
        } else {
            console.error('API Client: Failed to join room:', result);
        }

        return result;
    }

    async startGame() {
        if (!this.currentRoom || !this.currentPlayer) {
            return {
                success: false,
                message: 'Not in a room or player data missing'
            };
        }

        console.log(`Attempting to start game as player ${this.currentPlayer.id} in room ${this.currentRoom.id}`);
        
        const result = await this.makeRequest(`${this.baseURL}/api/rooms/${this.currentRoom.id}/start`, {
            method: 'POST',
            body: JSON.stringify({
                playerId: this.currentPlayer.id
            })
        });

        if (!result.success) {
            console.error('Failed to start game:', result);
        }

        return result;
    }

    async getRoomState() {
        if (!this.currentRoom || !this.currentPlayer) {
            return {
                success: false,
                message: 'Not in a room'
            };
        }

        return await this.makeRequest(`${this.baseURL}/api/rooms/${this.currentRoom.id}/state?playerId=${this.currentPlayer.id}`);
    }

    async getGameState() {
        if (!this.currentRoom) {
            return {
                success: false,
                message: 'Not in a room'
            };
        }

        return await this.makeRequest(`${this.baseURL}/api/games/${this.currentRoom.id}`);
    }

    async rollDice(rolledNumber) {
        if (!this.currentRoom || !this.currentPlayer) {
            return {
                success: false,
                message: 'Not in a room'
            };
        }

        return await this.makeRequest(`${this.baseURL}/api/games/${this.currentRoom.id}/roll`, {
            method: 'POST',
            body: JSON.stringify({
                playerId: this.currentPlayer.id,
                rolledNumber: rolledNumber
            })
        });
    }

    async movePiece(pieceId) {
        if (!this.currentRoom || !this.currentPlayer) {
            return {
                success: false,
                message: 'Not in a room'
            };
        }

        return await this.makeRequest(`${this.baseURL}/api/games/${this.currentRoom.id}/move`, {
            method: 'POST',
            body: JSON.stringify({
                playerId: this.currentPlayer.id,
                pieceId
            })
        });
    }

    async leaveRoom() {
        if (!this.currentRoom || !this.currentPlayer) {
            return {
                success: false,
                message: 'Not in a room'
            };
        }

        // Emit leave room event via socket
        if (this.socket && this.isConnected) {
            this.socket.emit('leaveRoom', {
                roomId: this.currentRoom.id,
                playerId: this.currentPlayer.id
            });
        }

        // Clear session storage
        sessionStorage.removeItem('ludoCurrentPlayer');
        sessionStorage.removeItem('ludoCurrentRoom');

        // Clear current room and player
        this.currentRoom = null;
        this.currentPlayer = null;

        return {
            success: true
        };
    }
    connectToRoom() {
        if (!this.currentRoom || !this.currentPlayer) {
            console.warn('API Client: Cannot connect to room - missing room or player data:', {
                hasRoom: !!this.currentRoom,
                hasPlayer: !!this.currentPlayer
            });
            return false;
        }

        if (!this.socket || !this.isConnected) {
            console.warn('API Client: Cannot connect to room - socket not connected:', {
                hasSocket: !!this.socket,
                isConnected: this.isConnected
            });
            return false;
        }

        // Prevent duplicate room joins
        if (this.socket.roomJoined) {
            console.log('API Client: Already joined room, skipping connection');
            return true;
        }

        console.log(`API Client: Connecting to room ${this.currentRoom.id} as player ${this.currentPlayer.id}`);
        
        const roomData = {
            roomId: this.currentRoom.id,
            playerId: this.currentPlayer.id
        };

        console.log('API Client: Emitting joinRoom event with data:', roomData);
        
        this.socket.emit('joinRoom', roomData);

        return true;
    }

    // Method to restore session data
    restoreSession() {
        try {
            const savedPlayer = sessionStorage.getItem('ludoCurrentPlayer');
            const savedRoom = sessionStorage.getItem('ludoCurrentRoom');
            
            if (savedPlayer && savedRoom) {
                this.currentPlayer = JSON.parse(savedPlayer);
                this.currentRoom = JSON.parse(savedRoom);
                console.log('Session restored:', { player: this.currentPlayer, room: this.currentRoom });
                return true;
            }
        } catch (error) {
            console.error('Failed to restore session:', error);
        }
        return false;
    }

    disconnect() {
        if (this.socket) {
            this.socket.disconnect();
            this.socket = null;
        }
        this.isConnected = false;
        this.currentRoom = null;
        this.currentPlayer = null;
        this.reconnectAttempts = 0;
        this.isReconnecting = false;
        
        // Clear session storage
        sessionStorage.removeItem('ludoCurrentPlayer');
        sessionStorage.removeItem('ludoCurrentRoom');
    }

    // Utility methods
    getCurrentPlayer() {
        return this.currentPlayer;
    }

    getCurrentRoom() {
        return this.currentRoom;
    }

    isSocketConnected() {
        return this.isConnected && this.socket && this.socket.connected;
    }

    isHost() {
        return this.currentRoom && this.currentPlayer && 
               this.currentRoom.creatorId === this.currentPlayer.id;
    }
}

// Export for different environments
if (typeof module !== 'undefined' && module.exports) {
    module.exports = LudoAPIClient;
} else {
    window.LudoAPIClient = LudoAPIClient;
}