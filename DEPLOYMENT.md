# Ludo Game Deployment Guide - Railway

## Overview
This guide will help you deploy your Ludo game to Railway, a modern cloud platform that makes deployment simple.

## What We Fixed
✅ **Frontend-Backend Connection**: Updated `apiclient.js` to automatically detect the correct server URL in production
✅ **CORS Configuration**: Server already configured to accept connections from any origin in production
✅ **Port Configuration**: Server uses `process.env.PORT` for Railway's dynamic port assignment
✅ **Production Logging**: Updated console messages for production environment

## Step-by-Step Deployment

### 1. Install Railway CLI
```bash
npm install -g @railway/cli
```

### 2. Login to Railway
```bash
railway login
```
This will open your browser to authenticate with Railway.

### 3. Initialize Railway Project
```bash
railway init
```
This will create a new Railway project and link it to your local code.

### 4. Deploy Your Application
```bash
railway up
```
This will build and deploy your application to Railway.

### 5. Get Your Deployment URL
```bash
railway domain
```
This will show you the URL where your app is deployed (e.g., `https://your-app-name.railway.app`).

## How It Works in Production

### Frontend-Backend Connection
- **Local Development**: Frontend connects to `localhost:3000`
- **Production**: Frontend automatically connects to the same domain it's served from

### Example Flow:
1. User visits: `https://your-app-name.railway.app`
2. Frontend loads from: `https://your-app-name.railway.app`
3. Frontend connects to backend at: `https://your-app-name.railway.app` (same domain)
4. WebSocket connection established for real-time gameplay

## Testing Your Deployment

After deployment, test these features:

### 1. Homepage
- Visit your Railway URL
- Should see the main menu with options for Local Game, Online Game, etc.

### 2. Local Game
- Click "Local Game" 
- Should work without any server connection issues

### 3. Online Game
- Click "Online Game"
- Create a room
- Share the room code with another player
- Test multiplayer functionality

### 4. Real-time Features
- Test dice rolling
- Test piece movement
- Test player joining/leaving
- Test chat functionality

## Troubleshooting

### If the game doesn't load:
1. Check Railway logs: `railway logs`
2. Ensure all files are committed: `git status`
3. Redeploy: `railway up`

### If multiplayer doesn't work:
1. Check WebSocket connection in browser console
2. Verify CORS settings are working
3. Check if both players can access the same URL

### If you get connection errors:
1. Wait a few minutes for Railway to fully deploy
2. Check if the domain is accessible
3. Try refreshing the page

## Environment Variables
Your app doesn't require any environment variables, but Railway will automatically set:
- `NODE_ENV=production`
- `PORT` (dynamically assigned by Railway)

## Next Steps
After successful deployment:
1. **Custom Domain**: Add a custom domain in Railway dashboard
2. **Monitoring**: Set up monitoring and alerts
3. **Database**: Consider adding a database for persistent game data
4. **SSL**: Railway automatically provides SSL certificates

## Support
If you encounter issues:
1. Check Railway documentation: https://docs.railway.app
2. Check Railway logs: `railway logs`
3. Verify your code changes are committed and deployed

Your Ludo game should now work perfectly in production! 🎮 