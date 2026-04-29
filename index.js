#!/usr/bin/env node

import { program } from 'commander';
import express from 'express';
import open from 'open';
import axios from 'axios';
import chalk from 'chalk';
import Table from 'cli-table3';
import { saveCredentials, getCredentials, clearCredentials } from './credentials.js';

// --- Configuration ---
const BACKEND_URL = 'https://[YOUR_RAILWAY_URL]/api/v1'; // NO trailing slash
const GITHUB_CLIENT_ID = 'Ov23li6hK5B7x2PITfQO';
const LOCAL_PORT = 3000;

// --- API Client Setup ---
const api = axios.create({
    baseURL: BACKEND_URL,
    headers: { 'X-Client-Type': 'cli' }
});

// Automatically attach the access token to requests
api.interceptors.request.use((config) => {
    const creds = getCredentials();
    if (creds && creds.access_token) {
        config.headers.Authorization = `Bearer ${creds.access_token}`;
    }
    return config;
});

// --- Helper: Print Table ---
function printProfilesTable(profiles) {
    const table = new Table({
        head: [chalk.cyan('ID'), chalk.cyan('Name'), chalk.cyan('Gender'), chalk.cyan('Age'), chalk.cyan('Country')],
        colWidths: [40, 20, 10, 10, 20]
    });

    profiles.forEach(p => {
        table.push([p.id, p.name, p.gender, p.age, p.country_name || 'N/A']);
    });
    console.log(table.toString());
}

// --- Commands ---

program
    .name('insighta')
    .description('Insighta Labs+ Command Line Interface')
    .version('1.0.0');

program
    .command('login')
    .description('Authenticate via GitHub')
    .action(async () => {
        console.log(chalk.yellow('Starting GitHub authentication...'));
        const app = express();
        
        let server;
        app.get('/callback', async (req, res) => {
            const code = req.query.code;
            if (!code) {
                res.send('<h1>Authentication failed. No code provided.</h1>');
                return;
            }

            try {
                // Send code to our backend to exchange for JWTs
                const response = await api.post('/auth/github/callback', { code });
                saveCredentials(response.data);
                
                res.send('<h1>Authentication Successful!</h1><p>You can close this window and return to your terminal.</p>');
                console.log(chalk.green('✔ Successfully logged in!'));
                console.log(chalk.gray(`Logged in as: ${response.data.user.username} (${response.data.user.role})`));
            } catch (error) {
                res.send('<h1>Authentication Failed</h1><p>Check terminal for errors.</p>');
                console.error(chalk.red('✘ Failed to authenticate with backend:'), error.response?.data?.message || error.message);
            } finally {
                setTimeout(() => server.close(), 1000); // Shut down local server
            }
        });

        server = app.listen(LOCAL_PORT, async () => {
            const githubAuthUrl = `https://github.com/login/oauth/authorize?client_id=${GITHUB_CLIENT_ID}&redirect_uri=http://localhost:${LOCAL_PORT}/callback`;
            console.log(chalk.cyan('Opening browser to: ') + githubAuthUrl);
            await open(githubAuthUrl);
        });
    });

program
    .command('whoami')
    .description('Check current logged in user and role')
    .action(async () => {
        try {
            const response = await api.get('/auth/me');
            console.log(chalk.green(`User: ${response.data.data.username}`));
            console.log(chalk.green(`Role: ${response.data.data.role}`));
        } catch (error) {
            console.log(chalk.red('Not logged in or token expired. Run `insighta login`.'));
        }
    });

program
    .command('logout')
    .description('Clear local credentials')
    .action(() => {
        clearCredentials();
        console.log(chalk.green('✔ Logged out successfully.'));
    });

const profilesCmd = program.command('profiles').description('Manage profiles');

profilesCmd
    .command('list')
    .description('List profiles')
    .option('-l, --limit <number>', 'Number of profiles to return', '10')
    .action(async (options) => {
        try {
            const response = await api.get(`/profiles?limit=${options.limit}`);
            printProfilesTable(response.data.data);
            console.log(chalk.gray(`Showing ${response.data.data.length} of ${response.data.meta.total_records} total records.`));
        } catch (error) {
            console.error(chalk.red('✘ Failed to fetch profiles:'), error.response?.data?.message || error.message);
        }
    });

profilesCmd
    .command('search <query>')
    .description('Search profiles using natural language')
    .action(async (query) => {
        try {
            const response = await api.get(`/profiles/search?q=${encodeURIComponent(query)}`);
            printProfilesTable(response.data.data);
        } catch (error) {
            console.error(chalk.red('✘ Search failed:'), error.response?.data?.message || error.message);
        }
    });

profilesCmd
    .command('export')
    .description('Export profiles to CSV format in terminal')
    .action(async () => {
        try {
            const response = await api.get('/profiles/export');
            console.log(response.data); // Outputs raw CSV to terminal so user can redirect it: insighta profiles export > out.csv
        } catch (error) {
            console.error(chalk.red('✘ Export failed:'), error.response?.data?.message || error.message);
        }
    });

program.parse(process.argv);