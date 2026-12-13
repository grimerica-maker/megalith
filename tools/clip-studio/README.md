# Clip Studio

Turns one podcast episode into Shorts and longer cuts, lets you approve them, and posts them on a schedule to
YouTube, Facebook Pages and Instagram. It runs on the Megalith droplet beside the game, at low priority.

## Install (once)

Open the droplet's console (DigitalOcean → the droplet → Access → Launch Droplet Console) and paste:

    sudo bash /opt/megalith/tools/clip-studio/deploy/install.sh

It installs ffmpeg and Python, adds a swap file if memory is small, starts the service and the web address
`https://studio-<droplet-ip>.sslip.io`, and prints a one-time setup code. Updates after that arrive by themselves:
the game's updater pulls this folder from GitHub, and Clip Studio's own timer copies it over within 10 minutes.

## First visit

1. Enter the setup code and pick a password.
2. Setup page, top to bottom: Claude API key, YouTube channels, Facebook and Instagram, where each show's clips go,
   posting times. Each step has its own instructions on the page.

## Each episode

Upload → it transcribes (about as long as the episode, on the server's processor) → Claude picks the clips →
they're cut → you approve or skip each one (or all at once) → they post at the next free times.

## Where things live on the server

- Code: `/opt/clip-studio` · Data, clips and settings: `/var/lib/clip-studio` · Settings file: `/etc/clip-studio.env`
- Logs: `journalctl -u clip-studio -n 100`
- To remove: `systemctl disable --now clip-studio clip-studio-update.timer`, delete the Clip Studio block at the end of
  `/etc/caddy/Caddyfile` (a copy from before is in `Caddyfile.before-clip-studio`), `systemctl reload caddy`.
