import express from "express";
import cors from "cors";
import cookieParser from 'cookie-parser';
import helmet from 'helmet';

import { getAllowedOrigins } from './config/cors';
import { getTrustProxy } from './config/rateLimit';
import connectDB from './config/db';
import { authenticateToken, requireEnvironment } from './middelware';
import environmentRoutes from './routes/environmentRoutes';

import orgRoutes from './routes/organisationRoutes';
import authRoutes from './routes/auth';
import resourceRoutes from './routes/resourceRoutes';
import apiRoutes from './routes/apiRoutes';
import endpointRoutes from './routes/endpointRoutes';
import informationFieldRoutes from './routes/informationFieldRoutes';
import informationObjectRoutes from './routes/informationObjectRoutes';
import informationRelationRoutes from './routes/informationRelationRoutes';
import connectionRoutes from './routes/connectionRoutes';
import { keepExternalSourceRelationsInSync } from './services/externalSourceRelation.service';


import viewRoutes from './routes/canvas/viewRoutes';

const app = express();

// ✅ Connect to the database
connectDB();

// ✅ Middleware
// The real IP address of a user is needed for the login and signup limits (config/rateLimit.ts)
app.set('trust proxy', getTrustProxy());
// Security headers on every response, such as HTTPS only and no embedding in other websites
app.use(helmet());
app.use(cookieParser());
app.use(
  cors({
    origin: getAllowedOrigins(),
    credentials: true,
    allowedHeaders: ['Content-Type', 'X-Environment-Id'],
  })
);
app.use(express.json());


app.get('/test', (req, res) => {
  res.send('HELLO FROM MY EXPRESS APP')
})

app.use('/org', orgRoutes);
app.use('/auth', authRoutes);

// ** Environments ** //
app.use('/environments', environmentRoutes);

// All architecture data belongs to an environment: these routes need the X-Environment-Id header
// and only work for users with access to that environment. Logging in is checked here once, so the
// routers themselves do not use authenticateToken. Public routes are mounted without inEnvironment
const inEnvironment = [authenticateToken, requireEnvironment];

// Routes that change what external elements provide, what resources take in or how resources are connected:
// the relations from external elements are kept up to date after every change
const syncsExternalSources = keepExternalSourceRelationsInSync;

// ** Resources: everything in the landscape, from servers to the tables of a database ** //
// The routes that can change those relations sync them themselves
app.use('/resources', inEnvironment, resourceRoutes);

app.use('/apis', inEnvironment, syncsExternalSources, apiRoutes);

// ** Information ** //
app.use('/informationFields', inEnvironment, syncsExternalSources, informationFieldRoutes);
app.use('/informationObjects', inEnvironment, syncsExternalSources, informationObjectRoutes);
app.use('/informationRelations', inEnvironment, informationRelationRoutes);
app.use('/endpoints', inEnvironment, endpointRoutes);

// ** Connections ** //
app.use('/connections', inEnvironment, syncsExternalSources, connectionRoutes);


app.use('/views', inEnvironment, viewRoutes);

export default app;