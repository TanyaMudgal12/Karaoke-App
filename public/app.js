const bgAudio = document.getElementById('bg-music');
const lyricsContainer = document.getElementById('lyrics');
const startBtn = document.getElementById('start-btn');
const stopBtn = document.getElementById('stop-btn');
const downloadLink = document.getElementById('download-link');
const videoPreview = document.getElementById('video-preview');
const canvas = document.getElementById('karaoke-canvas');
const ctx = canvas.getContext('2d');

let lyrics = [];
let currentLine = -1;
let mediaRecorder;
let recordedChunks = [];
let finalStream;

let audioCtx = null;
let bgSource = null;
let micSource = null;
let destination = null;

let userStream = null;
let webcamVideo = null;
let isRecording = false;

// Load the lyrics once on app init
async function loadLyrics() {
    const response = await fetch('lyrics.json');
    lyrics = await response.json();
    renderLyrics();
}

function renderLyrics() {
    lyricsContainer.innerHTML = '';
    lyrics.forEach(({ text }) => {
        const p = document.createElement('p');
        p.textContent = text;
        lyricsContainer.appendChild(p);
    });
}

function highlightLyrics() {
    const currentTime = bgAudio.currentTime;

    let newIndex = lyrics.findIndex((line, i) => {
        const nextTime = i + 1 < lyrics.length ? lyrics[i + 1].time : Infinity;
        return currentTime >= line.time && currentTime < nextTime;
    });

    if (newIndex !== currentLine) {
        if (currentLine >= 0 && lyricsContainer.children[currentLine]) {
            lyricsContainer.children[currentLine].classList.remove('highlight');
        }
        if (newIndex >= 0 && lyricsContainer.children[newIndex]) {
            lyricsContainer.children[newIndex].classList.add('highlight');
            lyricsContainer.scrollTop =
                lyricsContainer.children[newIndex].offsetTop - lyricsContainer.offsetTop;
        }
        currentLine = newIndex;
    }
}

// Initialize AudioContext and bgSource once
function setupAudioContext() {
    if (audioCtx) return; // Already initialized

    audioCtx = new (window.AudioContext || window.webkitAudioContext)();
    destination = audioCtx.createMediaStreamDestination();

    bgSource = audioCtx.createMediaElementSource(bgAudio);
    bgSource.connect(destination);
    bgSource.connect(audioCtx.destination);
}

// Prepare user media stream fresh on each recording start
async function prepareUserMedia() {
    userStream = await navigator.mediaDevices.getUserMedia({
        video: true,
        audio: true,
    });

    videoPreview.srcObject = userStream;

    webcamVideo = document.createElement('video');
    webcamVideo.srcObject = userStream;
    webcamVideo.muted = true;
    await webcamVideo.play();

    micSource = audioCtx.createMediaStreamSource(userStream);
    micSource.connect(destination);
}

async function startRecording() {
    if (isRecording) return;
    isRecording = true;
    recordedChunks = [];
    currentLine = -1;
    Array.from(lyricsContainer.children).forEach((child) =>
        child.classList.remove('highlight')
    );

    // Setup audio context & sources once
    setupAudioContext();

    // Prepare mic & webcam streams freshly
    await prepareUserMedia();

    // Reset bgAudio if it ended
    if (bgAudio.currentTime >= bgAudio.duration) bgAudio.currentTime = 0;

    // Sync highlighting with playback
    bgAudio.ontimeupdate = highlightLyrics;

    await bgAudio.play();

    function drawFrame() {
        if (webcamVideo && webcamVideo.readyState === webcamVideo.HAVE_ENOUGH_DATA) {
            ctx.drawImage(webcamVideo, 0, 0, canvas.width, canvas.height);
        } else {
            // Clear canvas or draw a placeholder if needed
            ctx.clearRect(0, 0, canvas.width, canvas.height);
        }

        if (currentLine >= 0) {
            ctx.font = '22px Arial';
            ctx.fillStyle = 'yellow';
            ctx.textAlign = 'center';
            ctx.fillText(lyrics[currentLine].text, canvas.width / 2, canvas.height - 40);
        }

        if (isRecording) requestAnimationFrame(drawFrame);
    }

    drawFrame();

    const canvasStream = canvas.captureStream(30);

    finalStream = new MediaStream([
        ...canvasStream.getVideoTracks(),
        ...destination.stream.getAudioTracks(),
    ]);

    mediaRecorder = new MediaRecorder(finalStream, {
        mimeType: 'video/webm;codecs=vp8,opus',
    });

    mediaRecorder.ondataavailable = (e) => {
        if (e.data.size > 0) recordedChunks.push(e.data);
    };

    mediaRecorder.onstop = handleRecordingStop;
    mediaRecorder.start();

    startBtn.disabled = true;
    stopBtn.disabled = false;
}

function stopRecording() {
    if (!isRecording) return;
    isRecording = false;

    if (mediaRecorder && mediaRecorder.state === 'recording') {
        mediaRecorder.stop();
    }

    bgAudio.pause();
    bgAudio.ontimeupdate = null;

    if (currentLine >= 0 && lyricsContainer.children[currentLine]) {
        lyricsContainer.children[currentLine].classList.remove('highlight');
    }
    currentLine = -1;

    startBtn.disabled = false;
    stopBtn.disabled = true;

    if (userStream) {
        userStream.getTracks().forEach((track) => track.stop());
        userStream = null;
    }
    webcamVideo = null;
}

function handleRecordingStop() {
    const recordedBlob = new Blob(recordedChunks, { type: 'video/webm' });

    downloadLink.href = URL.createObjectURL(recordedBlob);
    downloadLink.download = 'karaoke-recording.webm';
    downloadLink.style.display = 'inline-block';
    downloadLink.textContent = 'Download Karaoke Video';
}

startBtn.addEventListener('click', startRecording);
stopBtn.addEventListener('click', stopRecording);

loadLyrics();
