> **ZIP release 0.5.0-alpha.3 · Keeper raids** Read [DEPLOY.md](DEPLOY.md) first. The old GitHub installer below installs a different build.

# Megalith: Before the Flood

A shared-island browser game. A comet called the Dragon returns every 13,000 years; players decode
ancient texts, gather, build and fortify before the Great Flood ends the season.

This is the first build piece of the prototype:

- One island with four House regions (Atlas, Gadeirus, Mneseus, Azaes), identical land for each House
- Email sign-in links, no passwords
- 3 moves a day, reset at 6 AM Mountain time for everyone
- Villagers: start with 3, recruit more with food, each one costing more
- Gathering: send villagers to a tile; they keep working while you're away
- Fortify (a move) and free plot building with materials
- A "while you were away" report and live map updates

## Run it locally

```
npm install
npm run dev      # http://localhost:3000, sign-in links shown on screen
npm test
```

## Put it on a server

On a fresh Ubuntu 24.04 droplet, as root:

```
curl -fsSL https://raw.githubusercontent.com/grimerica-maker/megalith/main/deploy/setup.sh | bash
```

Run the same command again to update. Settings are in `/etc/megalith.env`.
Set `RESEND_API_KEY` and remove `DEV=1` to send real sign-in emails.


## Updates

After the first setup, the server checks GitHub every 5 minutes (`megalith-update.timer`) and,
if `main` has new commits, pulls them, installs packages and restarts the game. To update by hand
instead: `bash /opt/megalith/deploy/setup.sh`. To see update history: `journalctl -u megalith-update`.
