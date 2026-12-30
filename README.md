# Corner House Model

A 3D model of a three-storey corner tube house in a hot climate. You can change
every room, piece of furniture, socket, pipe and tap on the floor plan. The
app works out the wiring loads, the water pressures, and how much sun each wall
and the roof take through the day, to show why the house is hot after the daytime.

Open it at **https://johnbui765.github.io/Accomodation-Model/**.
On iPhone, open it in Safari and choose Share > Add to Home Screen.
On Windows, open it in Chrome or Edge and choose Install.

It works offline after the first visit. Your layout is saved on your device
only. Use **Edit plan > Back up to a file** to keep a copy or move it to
another device.

The sizes start as placeholders. The electric and water figures are typical
values for checking ideas, not an engineer's design.

## For developers

No build step. Serve the folder and open it:

    npm install        # only needed for the tests
    npm run serve      # http://127.0.0.1:8080/Accomodation-Model/
    npm test           # unit, file and browser tests

See `CLAUDE.md` for the file layout and the rules this app follows.
three.js r128 is included in `vendor/` under its MIT licence.
