<h1 align="center">PinchReality</h1>

<p align="center"><b>Your fingers are the video editor.</b><br>Hand-controlled effects over your webcam, live in the browser.</p>

<p align="center"><img src="docs/img/pinch-reality.webp" width="960" alt="Three demo scenes: a finger frame that restyles what is inside it, a plant pulled out of the picture, and video windows opened in mid-air"></p>

<p align="center"><a href="README.es.md">Español</a></p>

| Do this | Get this |
|---|---|
| 🖼️ Make a frame with your fingers | One of 18 live filters inside it |
| ⏱️ Hold the frame still: 3, 2, 1 | A cutout you can carry around, or a video window |
| 🤏 Pinch | Grab, move, scale and rotate. Drag it off the edge to delete it |
| 🙂 Tilt your head | Next or previous filter |
| 🫥 Pick "Invisible" | Whatever you frame disappears |
| 🧢 Touch yourself with both index fingers | Swap your glasses, cap or necklace, or the fabric of your top and trousers (turn it on in "Vestuario") |

Then hit record: vertical or horizontal, straight to a video file.

## Try it

You need [Node 20.19+](https://nodejs.org), Chrome and a webcam.

```bash
git clone https://github.com/Saitamx/pinch-reality.git
cd pinch-reality && npm install
npm run dev
```

Open <http://localhost:5317>, choose **Creator** and start your camera. No camera? **Demo** plays by itself. The interface is in Spanish.

Your camera stays on your computer. Only the optional remote edits and voice send anything out, and both are off by default.

## Follow the experiments

[Instagram](https://www.instagram.com/saitam_jk/) · [EcoquerAI](https://www.instagram.com/ecoquerai/) · [EcoquerAI Labs](https://www.instagram.com/ecoquerai_labs/) · [YouTube](https://www.youtube.com/@ecoquerai) · [TikTok](https://www.tiktok.com/@ecoquerai) · [LinkedIn](https://www.linkedin.com/in/saitamsw/)

---

[Manual (Spanish)](docs/MANUAL.md) · Code under [MIT](LICENSE). Videos, models and packages keep [their own licenses](NOTICE.md). The animation above uses the drawn demo scene and [Wikimedia Commons clips](public/anio/CREDITOS.md), and is shared under CC BY-SA 4.0.
