- [Sparx Reader](https://sparxreader.com) - Online reading platform for schools.

## Private live browser viewer

During Sparx login, Demon can send an ephemeral Discord link to a read-only live browser feed. The link is a secret bearer link: share it with nobody. It expires after five minutes and stops working when the login browser closes. Form fields are visually masked in the feed.

Set `PUBLIC_BASE_URL` in the bot host's environment variables to the public HTTPS URL serving this bot (for example, the app's own HTTPS domain). Render deployments can use `RENDER_EXTERNAL_HOSTNAME` automatically. The host must route incoming web traffic to the same service port used by `PORT`.
