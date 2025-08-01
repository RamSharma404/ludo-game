const express = require('express');
const http = require('http');
const socketIo = require('socket.io');
const cors = require('cors');
const path = require('path');
const { v4: uuidv4 } = require('uuid');

const app = express();
const server = http.createServer(app);

// Enhanced Socket.IO CORS configuration
const io = socketIo(server, {
    cors: {
        origin: process.env.NODE_ENV === 'production' ? true : ['http://localhost:5500', 'http://127.0.0.1:5500', 'http://localhost:3000'],
        methods: ["GET", "POST"],
        allowedHeaders: ["Content-Type"],
        credentials: true
    }
});

// Middleware
app.use(cors({
    origin: process.env.NODE_ENV === 'production' ? true : ['http://localhost:5500', 'http://127.0.0.1:5500', 'http://localhost:3000'],
    methods: ["GET", "POST", "PUT", "DELETE"],
    allowedHeaders: ["Content-Type", "Authorization"],
    credentials: true
}));
app.use(express.json());

app.use((req, res, next) => {
    console.log(`${new Date().toISOString()} - ${req.method} ${req.path}`);
    next();
});

// Serve static files
app.use(express.static(path.join(__dirname)));
app.use(express.static(path.join(__dirname, 'public')));
app.get('/', (req, res) => {
    res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

// In-memory storage
const rooms = new Map();
const players = new Map();
const gameStates = new Map();
const socketToPlayer = new Map(); // Track socket to player mapping
const playerToSocket = new Map(); // Track player to socket mapping
const disconnectTimers = new Map();

// Game constants
const GAME_CONSTANTS = {
    MAX_PLAYERS: 4,
    MIN_PLAYERS: 2,
    COLORS: ['red', 'green', 'yellow', 'blue'],
    BOARD_SIZE: 15,
    TOTAL_UNIVERSAL_STEPS: 51,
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

function generateRoomCode() {
    const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';
    let result = '';
    for (let i = 0; i < 6; i++) {
        result += chars.charAt(Math.floor(Math.random() * chars.length));
    }
    console.log(`[ROOM] Generated room code: ${result}`);
    return result;
}

class Room {
    constructor(id, creatorId, isPrivate = false, maxPlayers = 4, autoStart = false) {
        this.id = id;
        this.roomCode = generateRoomCode();
        this.creatorId = creatorId;
        this.isPrivate = isPrivate;
        this.players = [];
        this.maxPlayers = maxPlayers;
        this.status = 'waiting';
        this.createdAt = new Date();
        this.gameState = null;
        this.autoStart = autoStart;
        this.hostHistory = [creatorId];
    }

    addPlayer(player) {
        if (this.players.length >= this.maxPlayers) {
            throw new Error('Room is full');
        }
        
        // Check if player is already in room
        const existingPlayerIndex = this.players.findIndex(p => p.id === player.id);
        if (existingPlayerIndex !== -1) {
            // Update existing player (reconnection)
            this.players[existingPlayerIndex] = { ...this.players[existingPlayerIndex], ...player };
            console.log(`[ROOM] Updated existing player ${player.id} in room ${this.id}`);
            return this.players[existingPlayerIndex];
        }
        
        // Assign color
        const usedColors = this.players.map(p => p.color);
        const availableColors = GAME_CONSTANTS.COLORS.filter(color => !usedColors.includes(color));
        
        if (availableColors.length === 0) {
            throw new Error('No colors available');
        }
        
        player.color = availableColors[0];
        player.joinedAt = new Date();
        player.isReady = true;
        player.status = 'active';
        
        this.players.push(player);
        console.log(`[ROOM] Added player ${player.id} (${player.name}) with color ${player.color} to room ${this.id}`);
        
        return player;
    }

    removePlayer(playerId) {
        const removedPlayer = this.players.find(p => p.id === playerId);
        if (!removedPlayer) {
            console.log(`[ROOM] Player ${playerId} not found in room ${this.id}`);
            return false;
        }

        this.players = this.players.filter(p => p.id !== playerId);
        console.log(`[ROOM] Removed player ${playerId} from room ${this.id}. Remaining: ${this.players.length}`);
        
        if (this.players.length === 0) {
            console.log(`[ROOM] Room ${this.id} is now empty`);
            return true; // Room should be deleted
        }
        
        // Handle host transfer only if the creator left
        if (this.creatorId === playerId && this.players.length > 0) {
            const oldHostId = this.creatorId;
            
            // Find new host - prefer previous hosts, then earliest joiner
            let newHost = null;
            for (const player of this.players) {
                if (this.hostHistory.includes(player.id)) {
                    newHost = player;
                    break;
                }
            }
            
            if (!newHost) {
                newHost = this.players.reduce((earliest, current) => {
                    const earliestJoinTime = earliest.joinedAt || new Date(0);
                    const currentJoinTime = current.joinedAt || new Date(0);
                    return earliestJoinTime <= currentJoinTime ? earliest : current;
                });
            }
            
            this.creatorId = newHost.id;
            if (!this.hostHistory.includes(newHost.id)) {
                this.hostHistory.push(newHost.id);
            }
            
            console.log(`[ROOM] Host transferred from ${oldHostId} to ${newHost.id} in room ${this.id}`);
            return 'hostTransferred';
        }
        
        return false;
    }

    getPlayer(playerId) {
        return this.players.find(p => p.id === playerId);
    }

    isHost(playerId) {
        return this.creatorId === playerId;
    }

    canStart() {
        return this.players.length >= GAME_CONSTANTS.MIN_PLAYERS && 
               this.status === 'waiting';
    }

    isFull() {
        return this.players.length >= this.maxPlayers;
    }

    shouldAutoStart() {
        return this.autoStart && this.isFull() && this.canStart();
    }

    toJSON() {
        return {
            id: this.id,
            roomCode: this.roomCode,
            creatorId: this.creatorId,
            players: this.players.map(p => ({
                id: p.id,
                name: p.name,
                color: p.color,
                isReady: p.isReady !== false,
                status: p.status || 'active',
                isHost: p.id === this.creatorId,
                socketId: p.socketId
            })),
            maxPlayers: this.maxPlayers,
            status: this.status,
            isPrivate: this.isPrivate,
            autoStart: this.autoStart,
            createdAt: this.createdAt,
            canStart: this.canStart()
        };
    }
}

class GameState {
    constructor(roomId, players) {
        console.log('[GAME_STATE] Initializing new game state:', {
            roomId,
            players: players.map(p => ({ id: p.id, name: p.name, color: p.color }))
        });

        this.roomId = roomId;
        this.players = players.map((player, index) => ({
            ...player,
            pieces: this.initializePieces(player.color),
            isCurrentPlayer: index === 0 // First player starts
        }));
        this.currentPlayerIndex = 0;
        this.lastRolledNumber = 0;
        this.canRollDice = true;
        this.canMovePiece = false;
        this.gamePhase = 'rolling';
        this.winner = null;
        this.createdAt = new Date();
        this.lastUpdated = new Date();
        this.turnStartTime = new Date();
        this.turnTimeoutSeconds = 30;

        console.log('[GAME_STATE] Game state initialized with:', {
            currentPlayer: this.players[this.currentPlayerIndex],
            totalPlayers: this.players.length,
            gamePhase: this.gamePhase
        });
    }

    initializePieces(color) {
        return Array.from({ length: 4 }, (_, index) => ({
            id: `${color}-piece-${index + 1}`,
            color: color,
            index: index,
            currentPathStep: -1,
            inYard: true,
            isHome: false,
            position: this.getYardPosition(color, index),
            lastMoved: null
        }));
    }

    getYardPosition(color, index) {
        const yardPositions = {
            red: [[2, 2], [2, 3], [3, 2], [3, 3]],
            green: [[2, 11], [2, 12], [3, 11], [3, 12]],
            yellow: [[11, 11], [11, 12], [12, 11], [12, 12]],
            blue: [[11, 2], [11, 3], [12, 2], [12, 3]]
        };
        return yardPositions[color][index];
    }

    getCurrentPlayer() {
        return this.players[this.currentPlayerIndex];
    }

    switchTurn() {
        console.log('[GAME_STATE] Switching turn:', {
            currentPlayerIndex: this.currentPlayerIndex,
            totalPlayers: this.players.length
        });

        // Update last turn info
        this.lastUpdated = new Date();
        this.turnStartTime = new Date();

        // Find next active player
        let nextPlayerIndex = this.currentPlayerIndex;
        let attempts = 0;
        do {
            nextPlayerIndex = (nextPlayerIndex + 1) % this.players.length;
            attempts++;
            if (attempts > this.players.length) {
                console.error('[GAME_STATE] No active players found to switch turn to');
                break;
            }
        } while (this.players[nextPlayerIndex].status === 'disconnected');

        this.players[this.currentPlayerIndex].isCurrentPlayer = false;
        this.currentPlayerIndex = nextPlayerIndex;
        this.players[this.currentPlayerIndex].isCurrentPlayer = true;
        this.canRollDice = true;
        this.canMovePiece = false;
        this.gamePhase = 'rolling';
        this.lastRolledNumber = 0;

        console.log('[GAME_STATE] Turn switched to:', {
            newCurrentPlayer: this.players[this.currentPlayerIndex],
            gamePhase: this.gamePhase
        });
    }

    checkWinner() {
        for (const player of this.players) {
            if (player.status !== 'disconnected') {
                const homePieces = player.pieces.filter(piece => piece.isHome).length;
                if (homePieces === 4) {
                    this.winner = player;
                    return true;
                }
            }
        }
        return false;
    }

    removePlayer(playerId) {
        const playerIndex = this.players.findIndex(p => p.id === playerId);
        if (playerIndex === -1) return false;

        // If it was this player's turn, switch to next player
        if (playerIndex === this.currentPlayerIndex) {
            this.switchTurn();
        }
        // Adjust currentPlayerIndex if removed player was before current player
        else if (playerIndex < this.currentPlayerIndex) {
            this.currentPlayerIndex--;
        }

        this.players = this.players.filter(p => p.id !== playerId);
        this.lastUpdated = new Date();

        return true;
    }

    addPlayer(player) {
        if (this.players.some(p => p.id === player.id)) return false;
        
        this.players.push({
            ...player,
            pieces: this.initializePieces(player.color),
            isCurrentPlayer: false
        });
        this.lastUpdated = new Date();
        
        return true;
    }

    toJSON() {
        return {
            roomId: this.roomId,
            players: this.players.map(player => ({
                ...player,
                pieces: player.pieces.map(piece => ({ ...piece }))
            })),
            currentPlayerIndex: this.currentPlayerIndex,
            lastRolledNumber: this.lastRolledNumber,
            canRollDice: this.canRollDice,
            canMovePiece: this.canMovePiece,
            gamePhase: this.gamePhase,
            winner: this.winner,
            createdAt: this.createdAt,
            lastUpdated: this.lastUpdated,
            turnStartTime: this.turnStartTime,
            turnTimeoutSeconds: this.turnTimeoutSeconds
        };
    }
}

// API Routes
app.get('/health', (req, res) => {
    res.json({
        success: true,
        message: 'Server is running',
        timestamp: new Date().toISOString(),
        rooms: rooms.size,
        players: players.size,
        games: gameStates.size
    });
});

app.get('/api/rooms', (req, res) => {
    try {
        const publicRooms = Array.from(rooms.values())
            .filter(room => !room.isPrivate && room.status === 'waiting')
            .map(room => room.toJSON());
        
        res.json({
            success: true,
            rooms: publicRooms
        });
    } catch (error) {
        console.error('Error getting rooms:', error);
        res.status(500).json({
            success: false,
            message: 'Failed to get rooms'
        });
    }
});

// Enhanced room creation
app.post('/api/rooms', (req, res) => {
    try {
        const { playerName, isPrivate = false, maxPlayers = 4, autoStart = false, playerColor = null } = req.body;
        
        console.log('[API] Room creation request:', { playerName, isPrivate, maxPlayers, autoStart, playerColor });
        
        if (!playerName || !playerName.trim()) {
            console.log('[API] Room creation failed: Missing player name');
            return res.status(400).json({
                success: false,
                message: 'Player name is required'
            });
        }

        if (!playerColor) {
            console.log('[API] Room creation failed: Missing player color');
            return res.status(400).json({
                success: false,
                message: 'Player color is required'
            });
        }

        const validMaxPlayers = Math.min(Math.max(parseInt(maxPlayers) || 4, 2), 4);
        const roomId = uuidv4();
        const playerId = uuidv4();
        
        const player = {
            id: playerId,
            name: playerName.trim(),
            color: playerColor,
            isReady: true,
            socketId: null,
            status: 'active'
        };

        const room = new Room(roomId, playerId, isPrivate, validMaxPlayers, autoStart);
        const addedPlayer = room.addPlayer(player);
        
        rooms.set(roomId, room);
        players.set(playerId, addedPlayer);

        console.log(`[API] Room created successfully:`, {
            roomId: roomId,
            roomCode: room.roomCode,
            createdBy: playerName,
            playerId: playerId,
            color: playerColor,
            isPrivate: isPrivate,
            maxPlayers: validMaxPlayers,
            autoStart: autoStart
        });

        // Return comprehensive room data
        const responseData = {
            success: true,
            room: room.toJSON(),
            playerId: playerId,
            roomId: roomId,
            roomCode: room.roomCode,
            message: `Room created successfully! Room code: ${room.roomCode}`
        };

        console.log('[API] Room creation response:', responseData);
        res.json(responseData);
    } catch (error) {
        console.error('[API] Error creating room:', error);
        res.status(500).json({
            success: false,
            message: error.message || 'Failed to create room'
        });
    }
});
// Enhanced room joining endpoint
app.post('/api/rooms/:roomIdentifier/join', (req, res) => {
    try {
        const { roomIdentifier } = req.params;
        const { playerName, playerColor } = req.body;

        console.log('[API] Room join request:', { roomIdentifier, playerName, playerColor });

        if (!playerName || !playerName.trim()) {
            console.log('[API] Join failed: Missing player name');
            return res.status(400).json({
                success: false,
                message: 'Player name is required'
            });
        }

        // Find room by ID or room code
        let room = rooms.get(roomIdentifier);
        if (!room) {
            console.log(`[API] Room not found by ID ${roomIdentifier}, searching by room code...`);
            const searchCode = roomIdentifier.toUpperCase();
            console.log(`[API] Searching for room code: ${searchCode}`);
            console.log(`[API] Available room codes:`, Array.from(rooms.values()).map(r => r.roomCode));
            room = Array.from(rooms.values()).find(r => r.roomCode === searchCode);
        }

        if (!room) {
            console.log('[API] Join failed: Room not found');
            console.log(`[API] Searched for: ${roomIdentifier} (${roomIdentifier.toUpperCase()})`);
            console.log(`[API] Available rooms:`, Array.from(rooms.values()).map(r => ({ id: r.id, code: r.roomCode, isPrivate: r.isPrivate })));
            return res.status(404).json({
                success: false,
                message: 'Room not found'
            });
        }

        if (room.status !== 'waiting') {
            console.log('[API] Join failed: Game already started');
            return res.status(400).json({
                success: false,
                message: 'Game already started'
            });
        }

        if (room.isFull()) {
            console.log('[API] Join failed: Room is full');
            return res.status(400).json({
                success: false,
                message: 'Room is full'
            });
        }

        // If color is not provided, assign an available color
        let assignedColor = playerColor;
        if (!assignedColor) {
            const usedColors = room.players.map(p => p.color);
            assignedColor = GAME_CONSTANTS.COLORS.find(color => !usedColors.includes(color));
            if (!assignedColor) {
                console.log('[API] Join failed: No colors available');
                return res.status(400).json({
                    success: false,
                    message: 'No colors available'
                });
            }
        } else if (room.players.some(p => p.color === assignedColor)) {
            console.log('[API] Join failed: Color already taken');
            return res.status(400).json({
                success: false,
                message: 'Color already taken'
            });
        }

        const playerId = uuidv4();
        const player = {
            id: playerId,
            name: playerName.trim(),
            color: assignedColor,
            isReady: true,
            socketId: null,
            status: 'active'
        };

        const addedPlayer = room.addPlayer(player);
        players.set(playerId, addedPlayer);

        console.log(`[API] Player joined successfully:`, {
            playerId: playerId,
            playerName: playerName,
            roomId: room.id,
            roomCode: room.roomCode,
            color: assignedColor
        });

        res.json({
            success: true,
            room: room.toJSON(),
            playerId: playerId,
            roomId: room.id,
            roomCode: room.roomCode,
            playerColor: assignedColor
        });
    } catch (error) {
        console.error('[API] Error joining room:', error);
        res.status(500).json({
            success: false,
            message: error.message || 'Failed to join room'
        });
    }
});

// Enhanced game start - FIXED TO PREVENT GAME STOPPING
app.post('/api/rooms/:roomId/start', (req, res) => {
    try {
        const { roomId } = req.params;
        const { playerId } = req.body;

        console.log(`[START_GAME] Request from player ${playerId} for room ${roomId}`);

        const room = rooms.get(roomId);
        if (!room) {
            console.log(`[START_GAME] Room ${roomId} not found`);
            return res.status(404).json({
                success: false,
                message: 'Room not found'
            });
        }

        const player = players.get(playerId);
        if (!player) {
            console.log(`[START_GAME] Player ${playerId} not found in global players`);
            return res.status(404).json({
                success: false,
                message: 'Player not found. Please rejoin the room.'
            });
        }

        const playerInRoom = room.players.find(p => p.id === playerId);
        if (!playerInRoom) {
            console.log(`[START_GAME] Player ${playerId} not found in room ${roomId}`);
            return res.status(403).json({
                success: false,
                message: 'You are not in this room'
            });
        }

        if (!room.isHost(playerId)) {
            console.log(`[START_GAME] Player ${playerId} is not host. Host is ${room.creatorId}`);
            return res.status(403).json({
                success: false,
                message: 'Only the host can start the game'
            });
        }

        if (!room.canStart()) {
            console.log(`[START_GAME] Room ${roomId} cannot start. Players: ${room.players.length}, Status: ${room.status}`);
            return res.status(400).json({
                success: false,
                message: `Need at least ${GAME_CONSTANTS.MIN_PLAYERS} players to start. Current: ${room.players.length}`
            });
        }

        // Check if game is already running
        if (room.status === 'playing') {
            const existingGameState = gameStates.get(roomId);
            if (existingGameState) {
                console.log(`[START_GAME] Game already running in room ${roomId}, returning existing state`);
                return res.json({
                    success: true,
                    message: 'Game already started',
                    gameState: existingGameState.toJSON(),
                    room: room.toJSON()
                });
            }
        }

        // Start the game
        console.log(`[START_GAME] Starting game with players:`, room.players.map(p => ({ id: p.id, name: p.name, color: p.color })));
        
        room.status = 'playing';
        
        // Create a clean copy of players for game state
        const gamePlayers = room.players.map(p => ({
            id: p.id,
            name: p.name,
            color: p.color,
            isReady: p.isReady,
            status: p.status || 'active',
            socketId: p.socketId
        }));
        
        const gameState = new GameState(roomId, gamePlayers);
        gameStates.set(roomId, gameState);

        console.log(`[START_GAME] Game state initialized:`, {
            roomId: gameState.roomId,
            players: gameState.players.map(p => ({
                id: p.id,
                name: p.name,
                color: p.color,
                isCurrentPlayer: p.isCurrentPlayer
            })),
            currentPlayerIndex: gameState.currentPlayerIndex
        });

        // Prepare game start data
        const gameStartData = {
            gameState: gameState.toJSON(),
            startedBy: player.name,
            manualStart: true,
            room: room.toJSON()
        };

        console.log(`[START_GAME] Emitting gameStarted event to room ${roomId}`);

        // Send success response first
        res.json({
            success: true,
            message: 'Game started successfully',
            gameState: gameState.toJSON(),
            room: room.toJSON()
        });

        // Then emit to all players in the room with a small delay
        setTimeout(() => {
            io.to(roomId).emit('gameStarted', gameStartData);
            console.log(`[START_GAME] Game started successfully in room ${roomId}`);
        }, 500);

    } catch (error) {
        console.error(`[START_GAME] Error starting game:`, error);
        res.status(500).json({
            success: false,
            message: error.message || 'Failed to start game'
        });
    }
});

app.get('/api/rooms/:roomId/state', (req, res) => {
    try {
        const { roomId } = req.params;
        const { playerId } = req.query;

        const room = rooms.get(roomId);
        if (!room) {
            return res.status(404).json({
                success: false,
                message: 'Room not found'
            });
        }

        const player = players.get(playerId);
        if (!player || !room.players.find(p => p.id === playerId)) {
            return res.status(403).json({
                success: false,
                message: 'You are not in this room'
            });
        }

        const gameState = gameStates.get(roomId);
        
        res.json({
            success: true,
            room: room.toJSON(),
            gameState: gameState ? gameState.toJSON() : null,
            player: {
                id: player.id,
                name: player.name,
                isHost: room.isHost(playerId)
            }
        });
    } catch (error) {
        console.error('Error getting room state:', error);
        res.status(500).json({
            success: false,
            message: 'Failed to get room state'
        });
    }
});

// Game API routes
app.get('/api/games/:roomId', (req, res) => {
    try {
        const { roomId } = req.params;
        const gameState = gameStates.get(roomId);
        if (!gameState) {
            return res.status(404).json({
                success: false,
                message: 'Game not found'
            });
        }
        res.json({
            success: true,
            gameState: gameState.toJSON()
        });
    } catch (error) {
        console.error('Error getting game state:', error);
        res.status(500).json({
            success: false,
            message: 'Failed to get game state'
        });
    }
});

// Fixed Socket.IO joinRoom handler to prevent game state corruption
io.on('connection', (socket) => {
    console.log(`[SOCKET] New connection: ${socket.id}`);

    socket.on('joinRoom', async (data) => {
        const { roomId, playerId } = data;
        console.log(`[SOCKET] joinRoom request: ${socket.id} -> room ${roomId}, player ${playerId}`);
        
        const room = rooms.get(roomId);
        const player = players.get(playerId);
        
        if (!room) {
            console.log(`[SOCKET] Room ${roomId} not found`);
            socket.emit('error', { 
                message: 'Room not found',
                critical: true 
            });
            return;
        }

        if (!player) {
            console.log(`[SOCKET] Player ${playerId} not found`);
            socket.emit('error', { 
                message: 'Player not found. Please rejoin.',
                critical: true
            });
            return;
        }

        // Check if player is already connected with a different socket
        const existingSocket = playerToSocket.get(playerId);
        if (existingSocket && existingSocket !== socket.id) {
            console.log(`[SOCKET] Player ${playerId} already connected with socket ${existingSocket}, disconnecting old socket`);
            const oldSocket = io.sockets.sockets.get(existingSocket);
            if (oldSocket) {
                oldSocket.disconnect();
            }
            playerToSocket.delete(playerId);
            socketToPlayer.delete(existingSocket);
        }

        // Update player's socket ID and clear any disconnect timers
        player.socketId = socket.id;
        player.status = 'active';
        socketToPlayer.set(socket.id, playerId);
        playerToSocket.set(playerId, socket.id);
        
        if (disconnectTimers.has(playerId)) {
            clearTimeout(disconnectTimers.get(playerId));
            disconnectTimers.delete(playerId);
            console.log(`[SOCKET] Cleared disconnect timer for player ${playerId}`);
        }
        
        // Ensure player is in room
        let playerInRoom = room.players.find(p => p.id === playerId);
        if (!playerInRoom) {
            // Try to add player back if they were previously in the room
            if (room.status === 'playing') {
                const gameState = gameStates.get(roomId);
                if (gameState && gameState.players.some(p => p.id === playerId)) {
                    console.log(`[SOCKET] Restoring player ${playerId} to room ${roomId}`);
                    room.addPlayer(player);
                    playerInRoom = room.players.find(p => p.id === playerId);
                } else {
                    console.log(`[SOCKET] Player ${playerId} not found in room or game state`);
                    socket.emit('error', { 
                        message: 'Cannot rejoin game. Please return to lobby.',
                        critical: true
                    });
                    return;
                }
            } else {
                console.log(`[SOCKET] Player ${playerId} not in room, cannot join`);
                socket.emit('error', { 
                    message: 'Cannot join room. Please return to lobby.',
                    critical: true
                });
                return;
            }
        }

        // Update player status
        playerInRoom.socketId = socket.id;
        playerInRoom.status = 'active';

        // Join socket room
        await socket.join(roomId);
        
        console.log(`[SOCKET] Player ${playerId} (${player.name}) joined room ${roomId} successfully`);

        // Get current game state
        const currentGameState = gameStates.get(roomId);
        
        // Send current state to the connecting player
        const roomJoinData = {
            room: room.toJSON(),
            gameState: currentGameState ? currentGameState.toJSON() : null,
            playerId: playerId
        };

        socket.emit('roomJoined', roomJoinData);

        // Notify other players
        if (room.status === 'playing' && currentGameState) {
            socket.to(roomId).emit('playerReconnected', {
                playerId: playerId,
                playerName: player.name,
                room: room.toJSON(),
                gameState: currentGameState.toJSON()
            });
        } else {
            socket.to(roomId).emit('playerJoined', {
                room: room.toJSON(),
                newPlayer: {
                    id: player.id,
                    name: player.name,
                    color: playerInRoom.color
                }
            });
        }
    });

    socket.on('leaveRoom', (data) => {
        const { roomId, playerId } = data;
        console.log(`[SOCKET] Player ${playerId} requesting to leave room ${roomId}`);
        
        // This is an intentional leave, so handle it properly
        handlePlayerLeave(socket, roomId, playerId, false);
    });

    socket.on('disconnect', (reason) => {
        console.log(`[SOCKET] Disconnect: ${socket.id}, reason: ${reason}`);
        
        const playerId = socketToPlayer.get(socket.id);
        if (playerId) {
            // Only handle disconnect if this was the player's active socket
            if (playerToSocket.get(playerId) === socket.id) {
                handlePlayerDisconnect(playerId, socket.id);
            }
        }
        
        socketToPlayer.delete(socket.id);
        playerToSocket.delete(playerId);
    });
});

// Fixed auto game start function
function startGameInRoom(room) {
    try {
        if (room.status !== 'waiting') {
            console.log(`[GAME] Room ${room.id} is not in waiting state (${room.status}), cannot auto-start`);
            return;
        }

        if (room.players.length < GAME_CONSTANTS.MIN_PLAYERS) {
            console.log(`[GAME] Not enough players in room ${room.id} for auto-start: ${room.players.length}`);
            return;
        }

        console.log(`[GAME] Auto-starting game in room ${room.id} with ${room.players.length} players`);
        
        room.status = 'playing';
        
        // Create a clean copy of players for game state
        const gamePlayers = room.players.map(p => ({
            id: p.id,
            name: p.name,
            color: p.color,
            isReady: p.isReady,
            status: p.status || 'active',
            socketId: p.socketId
        }));
        
        const gameState = new GameState(room.id, gamePlayers);
        gameStates.set(room.id, gameState);

        const gameStartData = {
            gameState: gameState.toJSON(),
            autoStarted: true,
            startedBy: 'System (Auto-start)',
            room: room.toJSON()
        };

        io.to(room.id).emit('gameStarted', gameStartData);

        console.log(`[GAME] Auto-started game in room ${room.id} successfully`);
    } catch (error) {
        console.error(`[GAME] Failed to auto-start game in room ${room.id}:`, error);
        // Reset room status on error
        if (room) {
            room.status = 'waiting';
        }
    }
}

function handlePlayerLeave(socket, roomId, playerId, isDisconnect = false) {
    console.log(`[LEAVE] Player ${playerId} leaving room ${roomId}, isDisconnect: ${isDisconnect}`);
    
    const room = rooms.get(roomId);
    if (!room) {
        console.log(`[LEAVE] Room ${roomId} not found`);
        return;
    }

    socket.leave(roomId);
    
    const removeResult = room.removePlayer(playerId);
    
    if (removeResult === true) {
        // Room is empty, delete it
        rooms.delete(roomId);
        gameStates.delete(roomId);
        console.log(`[LEAVE] Room ${roomId} deleted (empty)`);
    } else if (removeResult === 'hostTransferred') {
        // Host was transferred
        console.log(`[LEAVE] Host transferred in room ${roomId}`);
        io.to(roomId).emit('playerDisconnected', {
            playerId: playerId,
            playerName: players.get(playerId)?.name || 'Unknown',
            room: room.toJSON(),
            hostTransferred: true
        });
    } else {
        // Normal player left
        io.to(roomId).emit('playerLeft', {
            playerId: playerId,
            playerName: players.get(playerId)?.name || 'Unknown',
            room: room.toJSON(),
            wasDisconnect: isDisconnect
        });
    }

    // Clean up player data if not a temporary disconnect
    if (!isDisconnect) {
        players.delete(playerId);
        if (disconnectTimers.has(playerId)) {
            clearTimeout(disconnectTimers.get(playerId));
            disconnectTimers.delete(playerId);
        }
    }
}

// Fixed player disconnect handling to prevent deadlocks
function handlePlayerDisconnect(playerId, socketId) {
    const player = players.get(playerId);
    if (!player) {
        console.log(`[DISCONNECT] Player ${playerId} not found`);
        return;
    }

    // Mark as disconnected but don't remove immediately
    player.status = 'disconnected';
    player.socketId = null;

    // Find the room this player is in
    let playerRoom = null;
    for (const [roomId, room] of rooms.entries()) {
        const roomPlayer = room.players.find(p => p.id === playerId);
        if (roomPlayer) {
            roomPlayer.status = 'disconnected';
            playerRoom = { roomId, room };
            break;
        }
    }

    if (playerRoom) {
        const { roomId, room } = playerRoom;
        
        // If game is active, give longer grace period
        const gracePeriod = room.status === 'playing' ? 60000 : 30000; // 60s for active games, 30s for waiting
        
        // Notify other players of temporary disconnection
        io.to(roomId).emit('playerDisconnectedTemp', {
            playerId: playerId,
            playerName: player.name,
            gracePeriod: gracePeriod,
            room: room.toJSON()
        });

        console.log(`[DISCONNECT] Player ${playerId} (${player.name}) temporarily disconnected from room ${roomId}, grace period: ${gracePeriod}ms`);

        // Set timer for permanent disconnect
        if (disconnectTimers.has(playerId)) {
            clearTimeout(disconnectTimers.get(playerId));
        }
        
        const timer = setTimeout(() => {
            console.log(`[DISCONNECT] Grace period expired for player ${playerId}`);
            handlePlayerDisconnectTimeout(playerId, roomId);
        }, gracePeriod);

        disconnectTimers.set(playerId, timer);
    }
}

// Fixed player disconnect timeout to prevent deadlocks
function handlePlayerDisconnectTimeout(playerId, roomId) {
    const player = players.get(playerId);
    const room = rooms.get(roomId);
    
    if (!player || !room) {
        disconnectTimers.delete(playerId);
        return;
    }

    // If player has reconnected, don't remove them
    if (player.status !== 'disconnected') {
        console.log(`[DISCONNECT_TIMEOUT] Player ${playerId} has reconnected, ignoring timeout`);
        disconnectTimers.delete(playerId);
        return;
    }

    console.log(`[DISCONNECT_TIMEOUT] Permanently removing player ${playerId} from room ${roomId}`);

    const wasHost = room.isHost(playerId);
    const wasGameActive = room.status === 'playing';
    const removeResult = room.removePlayer(playerId);
    
    if (removeResult === true) {
        // Room is empty, delete it
        rooms.delete(roomId);
        gameStates.delete(roomId);
        console.log(`[DISCONNECT_TIMEOUT] Room ${roomId} deleted due to disconnect`);
    } else {
        // If game was active and we still have players, keep the game going
        if (wasGameActive && room.players.length > 0) {
            const gameState = gameStates.get(roomId);
            if (gameState) {
                // Remove the disconnected player from game state
                gameState.players = gameState.players.filter(p => p.id !== playerId);
                
                // Adjust current player index if needed
                if (gameState.currentPlayerIndex >= gameState.players.length) {
                    gameState.currentPlayerIndex = 0;
                }
                
                // Ensure someone is marked as current player
                gameState.players.forEach((p, index) => {
                    p.isCurrentPlayer = (index === gameState.currentPlayerIndex);
                });
                
                // Update the game state
                gameStates.set(roomId, gameState);
                
                // Notify remaining players of the updated game state
                io.to(roomId).emit('gameStateUpdated', {
                    gameState: gameState.toJSON(),
                    room: room.toJSON()
                });
                
                console.log(`[DISCONNECT_TIMEOUT] Updated game state after player ${playerId} disconnect`);
            }
        }
        
        // Notify remaining players
        io.to(roomId).emit('playerDisconnected', {
            playerId: playerId,
            playerName: player.name,
            room: room.toJSON(),
            hostTransferred: removeResult === 'hostTransferred',
            gameActive: wasGameActive
        });
    }

    // Clean up player data
    players.delete(playerId);
    disconnectTimers.delete(playerId);
    playerToSocket.delete(playerId);
}

// Game logic functions
function getEligiblePieces(gameState, player, rolledNumber) {
    console.log(`🎲 [SERVER] getEligiblePieces called for ${player.name} (${player.color}), rolled: ${rolledNumber}`);
    
    const eligiblePieces = [];

    if (rolledNumber === 6) {
        const yardPieces = player.pieces.filter(p => p.inYard);
        console.log(`🎲 [SERVER] Rolled 6! Found ${yardPieces.length} yard pieces:`, yardPieces.map(p => p.id));
        eligiblePieces.push(...yardPieces);
    } else {
        const yardPieces = player.pieces.filter(p => p.inYard);
        console.log(`🎲 [SERVER] Rolled ${rolledNumber} (not 6), ${yardPieces.length} yard pieces are NOT eligible`);
    }

    const boardPieces = player.pieces.filter(p => !p.inYard && !p.isHome);
    console.log(`🎲 [SERVER] Checking ${boardPieces.length} board pieces for movement`);
    
    for (const piece of boardPieces) {
        if (canPieceMove(piece, rolledNumber)) {
            console.log(`🎲 [SERVER] Board piece ${piece.id} can move ${rolledNumber} steps from step ${piece.currentPathStep}`);
            eligiblePieces.push(piece);
        } else {
            console.log(`🎲 [SERVER] Board piece ${piece.id} cannot move ${rolledNumber} steps`);
        }
    }

    console.log(`🎲 [SERVER] Total eligible pieces for ${player.name}: ${eligiblePieces.length}`);
    return eligiblePieces.map(p => ({ id: p.id, color: p.color }));
}

function canPieceMove(piece, rolledNumber) {
    const newPathStep = piece.currentPathStep + rolledNumber;
    return newPathStep <= GAME_CONSTANTS.TOTAL_UNIVERSAL_STEPS + 5;
}

function executePieceMove(gameState, piece, rolledNumber) {
    try {
        let captureOccurred = false;
        let reachedHome = false;

        if (piece.inYard && rolledNumber === 6) {
            piece.inYard = false;
            piece.currentPathStep = 0;
            piece.position = getPositionFromPathStep(piece.color, 0);
            piece.playerId = gameState.players.find(p => 
                p.pieces.some(pc => pc.id === piece.id)
            )?.id;
        } else if (!piece.inYard && !piece.isHome) {
            const newPathStep = piece.currentPathStep + rolledNumber;
            
            if (newPathStep === GAME_CONSTANTS.TOTAL_UNIVERSAL_STEPS + 5) {
                piece.isHome = true;
                piece.currentPathStep = newPathStep;
                piece.position = null;
                reachedHome = true;
            } else if (newPathStep <= GAME_CONSTANTS.TOTAL_UNIVERSAL_STEPS + 5) {
                piece.currentPathStep = newPathStep;
                piece.position = getPositionFromPathStep(piece.color, newPathStep);
                piece.playerId = gameState.players.find(p => 
                    p.pieces.some(pc => pc.id === piece.id)
                )?.id;
                
                captureOccurred = checkAndHandleCapture(gameState, piece);
            } else {
                throw new Error('Invalid move: would exceed board');
            }
        } else {
            throw new Error('Invalid move: piece cannot move');
        }

        return {
            success: true,
            captureOccurred: captureOccurred,
            reachedHome: reachedHome,
            newPosition: piece.position,
            movingPieceId: piece.id
        };
    } catch (error) {
        console.error('Error in executePieceMove:', error);
        return {
            success: false,
            message: error.message
        };
    }
}

function getPositionFromPathStep(color, pathStep) {
    if (pathStep < 0) return null;
    
    if (pathStep < GAME_CONSTANTS.TOTAL_UNIVERSAL_STEPS) {
        const startIndex = GAME_CONSTANTS.UNIVERSAL_PATH_START_INDICES[color];
        const coordIndex = (startIndex + pathStep) % GAME_CONSTANTS.PATH_COORDS.length;
        return GAME_CONSTANTS.PATH_COORDS[coordIndex];
    } else if (pathStep < GAME_CONSTANTS.TOTAL_UNIVERSAL_STEPS + 6) {
        const homeStep = pathStep - GAME_CONSTANTS.TOTAL_UNIVERSAL_STEPS;
        return getHomePathPosition(color, homeStep);
    }
    
    return null;
}

function getHomePathPosition(color, step) {
    const homePaths = {
        red: [[7, 1], [7, 2], [7, 3], [7, 4], [7, 5], [7, 6]],
        green: [[1, 7], [2, 7], [3, 7], [4, 7], [5, 7], [6, 7]],
        yellow: [[7, 13], [7, 12], [7, 11], [7, 10], [7, 9], [7, 8]],
        blue: [[13, 7], [12, 7], [11, 7], [10, 7], [9, 7], [8, 7]]
    };
    return homePaths[color][step];
}

function checkAndHandleCapture(gameState, movingPiece) {
    console.log(`🎯 [SERVER] checkAndHandleCapture called for piece ${movingPiece.id} at position ${movingPiece.position}`);
    
    if (isSafePosition(movingPiece.position)) {
        console.log(`🎯 [SERVER] Position is safe, no capture possible`);
        return false;
    }

    let captureOccurred = false;

    for (const player of gameState.players) {
        if (player.id === movingPiece.playerId) continue;

        for (const piece of player.pieces) {
            if (!piece.inYard && !piece.isHome && 
                piece.position[0] === movingPiece.position[0] && 
                piece.position[1] === movingPiece.position[1]) {
                
                console.log(`🎯 [SERVER] Capturing piece ${piece.id} (${piece.color}) at position ${piece.position}`);
                piece.inYard = true;
                piece.currentPathStep = -1;
                piece.position = getYardPosition(piece.color, piece.index);
                captureOccurred = true;
            }
        }
    }

    console.log(`🎯 [SERVER] Capture occurred: ${captureOccurred}`);
    return captureOccurred;
}

function getYardPosition(color, index) {
    const yardPositions = {
        red: [[2, 2], [2, 3], [3, 2], [3, 3]],
        green: [[2, 11], [2, 12], [3, 11], [3, 12]],
        yellow: [[11, 11], [11, 12], [12, 11], [12, 12]],
        blue: [[11, 2], [11, 3], [12, 2], [12, 3]]
    };
    return yardPositions[color][index];
}

function isSafePosition(position) {
    return GAME_CONSTANTS.SAFE_POINTS.some(sp => sp[0] === position[0] && sp[1] === position[1]);
}

// Game action endpoints
app.post('/api/games/:roomId/roll', (req, res) => {
    try {
        const { roomId } = req.params;
        const { playerId } = req.body;

        const gameState = gameStates.get(roomId);
        if (!gameState) {
            return res.status(404).json({
                success: false,
                message: 'Game not found'
            });
        }

        const currentPlayer = gameState.getCurrentPlayer();
        if (currentPlayer.id !== playerId) {
            return res.status(400).json({
                success: false,
                message: 'Not your turn'
            });
        }

        if (!gameState.canRollDice) {
            return res.status(400).json({
                success: false,
                message: 'Cannot roll dice now'
            });
        }

        // Use the rolled number from the client instead of generating our own
        const { rolledNumber: clientRolledNumber } = req.body;
        const rolledNumber = clientRolledNumber || Math.floor(Math.random() * 6) + 1;
        
        console.log(`🎲 Server received roll request from ${playerId}:`, {
            clientRolledNumber,
            finalRolledNumber: rolledNumber,
            usingClientNumber: !!clientRolledNumber
        });
        
        // Validate the rolled number (optional: can add anti-cheat logic here)
        if (clientRolledNumber && (clientRolledNumber < 1 || clientRolledNumber > 6)) {
            return res.status(400).json({
                success: false,
                message: 'Invalid rolled number'
            });
        }
        gameState.lastRolledNumber = rolledNumber;
        gameState.canRollDice = false;
        gameState.canMovePiece = true;
        gameState.gamePhase = 'moving';

        const eligiblePieces = getEligiblePieces(gameState, currentPlayer, rolledNumber);
        
        if (eligiblePieces.length === 0) {
            if (rolledNumber === 6) {
                gameState.canRollDice = true;
                gameState.canMovePiece = false;
                gameState.gamePhase = 'rolling';
            } else {
                gameState.switchTurn();
            }
        }

        io.to(roomId).emit('diceRolled', {
            playerId: playerId,
            rolledNumber: rolledNumber,
            gameState: gameState.toJSON(),
            eligiblePieces: eligiblePieces
        });

        res.json({
            success: true,
            rolledNumber: rolledNumber,
            gameState: gameState.toJSON(),
            eligiblePieces: eligiblePieces
        });
    } catch (error) {
        console.error('Error rolling dice:', error);
        res.status(500).json({
            success: false,
            message: 'Failed to roll dice'
        });
    }
});

app.post('/api/games/:roomId/move', (req, res) => {
    try {
        const { roomId } = req.params;
        const { playerId, pieceId } = req.body;

        const gameState = gameStates.get(roomId);
        if (!gameState) {
            return res.status(404).json({
                success: false,
                message: 'Game not found'
            });
        }

        const currentPlayer = gameState.getCurrentPlayer();
        if (currentPlayer.id !== playerId) {
            return res.status(400).json({
                success: false,
                message: 'Not your turn'
            });
        }

        if (!gameState.canMovePiece) {
            return res.status(400).json({
                success: false,
                message: 'Cannot move piece now'
            });
        }

        const piece = currentPlayer.pieces.find(p => p.id === pieceId);
        if (!piece) {
            return res.status(400).json({
                success: false,
                message: 'Piece not found'
            });
        }

        const moveResult = executePieceMove(gameState, piece, gameState.lastRolledNumber);
        if (!moveResult.success) {
            return res.status(400).json(moveResult);
        }

        gameState.canMovePiece = false;
        gameState.gamePhase = 'waiting';

        const hasExtraTurn = gameState.lastRolledNumber === 6 || 
                            moveResult.captureOccurred || 
                            moveResult.reachedHome;

        if (hasExtraTurn) {
            gameState.canRollDice = true;
            gameState.gamePhase = 'rolling';
        } else {
            gameState.switchTurn();
        }

        const hasWinner = gameState.checkWinner();

        io.to(roomId).emit('pieceMoved', {
            playerId: playerId,
            pieceId: pieceId,
            moveResult: moveResult,
            gameState: gameState.toJSON(),
            hasWinner: hasWinner
        });

        res.json({
            success: true,
            moveResult: moveResult,
            gameState: gameState.toJSON(),
            hasWinner: hasWinner
        });
    } catch (error) {
        console.error('Error moving piece:', error);
        res.status(500).json({
            success: false,
            message: 'Failed to move piece'
        });
    }
});

// Error handling middleware
app.use((err, req, res, next) => {
    console.error('Unhandled error:', err);
    res.status(500).json({
        success: false,
        message: 'Internal server error',
        error: process.env.NODE_ENV === 'development' ? err.message : 'Something went wrong'
    });
});

// Start server
const PORT = process.env.PORT || 3000;
server.listen(PORT, '0.0.0.0', () => {
    console.log(`Ludo game server running on port ${PORT}`);
    console.log(`WebSocket server ready for connections`);
    if (process.env.NODE_ENV === 'development') {
        console.log(`Access the game at: http://localhost:${PORT}`);
    } else {
        console.log(`Server deployed and ready for connections`);
    }
});

module.exports = { app, server, io };