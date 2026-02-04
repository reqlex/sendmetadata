const axios = require('axios');
const dotenv = require('dotenv');
dotenv.config();

const POLL_INTERVAL = 10000; // 10 Sekunden
const lastPlayed = new Map(); // Speichert letzte Track-IDs pro Station

async function requestStreamDetails() {
    const res = await axios.get('https://api.radioreg.net/organization/122/token/streams/details', {
        headers: {
            "X-API-KEY": process.env.API_KEY,
            "Content-Type": "application/json"
        }
    });
    console.info('Received stream details:');
    res.data.forEach(s => console.log(`  - ${s.name} (${s.streamUUID})`));
    return res.data;
}

async function fetchReyStations() {
    const res = await axios.get('https://api.rey.fm/stations/all');
    return res.data.stations;
}

function normalizeStationName(name) {
    return name.replace(/[\s-]/g, "").toLowerCase();
}

async function updateRadioreg(stream, track) {
    const payload = {
        title: track.title,
        artist: track.artist,
        art: track.cover
    };
    console.log(`Sending to radioreg:`, JSON.stringify(payload, null, 2));

    const res = await axios.post(`https://api.radioreg.net/stream/update/${stream.streamUUID}`, payload, {
        headers: {
            "X-API-KEY": process.env.API_KEY,
            "Content-Type": "application/json"
        }
    });
    console.log(`Response:`, res.status, res.data);
    console.log(`Updated: ${stream.name} -> ${track.artist} - ${track.title}`);
}

async function pollAndUpdate(streams) {
    try {
        const stations = await fetchReyStations();

        for (const station of stations) {
            if (!station.running || !station.now || station.now.length === 0) continue;

            const currentTrack = station.now[0];
            const trackId = currentTrack.id;

            // Nur updaten wenn sich der Track geändert hat
            if (lastPlayed.get(station.id) === trackId) continue;

            const stream = streams.find(s =>
                normalizeStationName(s.name) === normalizeStationName(station.name)
            );

            if (!stream) {
                console.warn(`Stream not found for station: ${station.name}`);
                continue;
            }

            try {
                await updateRadioreg(stream, currentTrack.media);
                lastPlayed.set(station.id, trackId);
            } catch (err) {
                console.error(`Failed to update ${station.name}:`, err.message);
                if (err.response) {
                    console.error(`Response:`, err.response.status, err.response.data);
                }
            }
        }
    } catch (err) {
        console.error('Poll failed:', err.message);
    }
}

async function main() {
    try {
        const streams = await requestStreamDetails();
        console.log(`Loaded ${streams.length} streams from radioreg`);

        // Initial poll
        await pollAndUpdate(streams);

        // Periodisches Polling
        setInterval(() => pollAndUpdate(streams), POLL_INTERVAL);
        console.log(`Polling every ${POLL_INTERVAL / 1000} seconds...`);
    } catch (err) {
        console.error('Startup failed:', err.message);
        process.exit(1);
    }
}

main();
