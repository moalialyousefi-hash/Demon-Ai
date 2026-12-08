require('dotenv').config();
const http = require('node:http');
const { Client, GatewayIntentBits, REST, Routes, SlashCommandBuilder, Events } = require('discord.js');
const { scrapePublicPage } = require('./scraper');
const { inspectPublicPage } = require('./browser-helper');

const token = process.env.DISCORD_TOKEN;
const clientId = process.env.CLIENT_ID;
if (!token || !clientId) {
  console.error('[CONFIG] Missing DISCORD_TOKEN or CLIENT_ID in Railway Variables.');
  process.exit(1);
}

const commands = [
  new SlashCommandBuilder().setName('ping').setDescription('Check whether Demon AI is online.'),
  new SlashCommandBuilder()
    .setName('browser')
    .setDescription('Open and inspect a permitted public webpage with the configured browser API.')
    .addStringOption(option => option.setName('url').setDescription('Public HTTP or HTTPS webpage URL').setRequired(true)),
  new SlashCommandBuilder()
    .setName('scrape')
    .setDescription('Read text from a permitted public webpage using ScraperAPI.')
    .addStringOption(option => option.setName('url').setDescription('Public HTTP or HTTPS webpage URL').setRequired(true))
].map(command => command.toJSON());

const client = new Client({ intents: [GatewayIntentBits.Guilds] });

const server = http.createServer((req, res) => {
  if (req.url === '/health' || req.url === '/') {
    res.writeHead(200, { 'content-type': 'text/plain; charset=utf-8' });
    return res.end('Demon AI is online.');
  }
  res.writeHead(404);
  res.end('Not found');
});

server.listen(Number(process.env.PORT) || 8080, '0.0.0.0', () => console.log('[HTTP] Health server listening.'));

client.once(Events.ClientReady, async readyClient => {
  console.log('[DISCORD] Logged in as ' + readyClient.user.tag);
  try {
    const rest = new REST({ version: '10' }).setToken(token);
    await rest.put(Routes.applicationCommands(clientId), { body: commands });
    console.log('[DISCORD] Registered /ping, /browser and /scrape.');
  } catch (error) {
    console.error('[DISCORD] Command registration failed:', error.message);
  }
});

client.on(Events.InteractionCreate, async interaction => {
  if (!interaction.isChatInputCommand()) return;
  if (interaction.commandName === 'ping') {
    return interaction.reply({ content: 'Pong! Demon AI is online.', ephemeral: true });
  }
  if (interaction.commandName === 'browser') {
    await interaction.deferReply({ ephemeral: true });
    try {
      const result = await inspectPublicPage(interaction.options.getString('url', true));
      const excerpt = result.text || '(No readable page text was found.)';
      await interaction.editReply({ content: '**' + result.title.slice(0, 180) + '**\\n' + result.url + '\\n\\n' + excerpt.slice(0, 1600) });
      console.log('[BROWSER] Inspected a permitted public page.');
    } catch (error) {
      console.error('[BROWSER]', error.message);
      await interaction.editReply('Browser request failed: ' + error.message.slice(0, 400));
    }
    return;
  }
  if (interaction.commandName === 'scrape') {
    await interaction.deferReply({ ephemeral: true });
    try {
      const result = await scrapePublicPage(interaction.options.getString('url', true));
      const excerpt = result.text || '(No readable page text was found.)';
      await interaction.editReply({
        content: '**' + result.title.replace(/[\r\n]/g, ' ').slice(0, 180) + '**\n' +
          result.url + '\n\n' + (excerpt.length > 1600 ? excerpt.slice(0, 1600) + '…' : excerpt)
      });
      console.log('[SCRAPER] Successfully read a permitted public page.');
    } catch (error) {
      console.error('[SCRAPER]', error.message);
      await interaction.editReply('Scrape failed: ' + error.message.slice(0, 500));
    }
  }
});

client.on(Events.Error, error => console.error('[DISCORD ERROR]', error));
process.on('unhandledRejection', error => console.error('[UNHANDLED REJECTION]', error));
client.login(token).catch(error => {
  console.error('[DISCORD LOGIN FAILED]', error.message);
  process.exit(1);
});
