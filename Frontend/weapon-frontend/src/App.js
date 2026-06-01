import { useState, useRef, useEffect, useCallback } from "react";
import axios from "axios";

const API = "http://localhost:5000";

// ── Alert Sound Function ──
const playAlertSound = () => {
  const audioCtx = new (window.AudioContext || window.webkitAudioContext)();
  [0, 0.3, 0.6].forEach(time => {
    const oscillator = audioCtx.createOscillator();
    const gainNode = audioCtx.createGain();
    oscillator.connect(gainNode);
    gainNode.connect(audioCtx.destination);
    oscillator.type = 'square';
    oscillator.frequency.value = 880;
    gainNode.gain.setValueAtTime(1, audioCtx.currentTime + time);
    gainNode.gain.exponentialRampToValueAtTime(0.001, audioCtx.currentTime + time + 0.25);
    oscillator.start(audioCtx.currentTime + time);
    oscillator.stop(audioCtx.currentTime + time + 0.25);
  });
};

// ═══════════════════════════════
// LIVE CAMERA COMPONENT
// ═══════════════════════════════
function LiveCamera() {
  const videoRef = useRef(null);
  const [active, setActive] = useState(false);
  const [detections, setDetections] = useState([]);
  const [resultFrame, setResultFrame] = useState(null);
  const intervalRef = useRef(null);

  const startCamera = async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: true });
      videoRef.current.srcObject = stream;
      setActive(true);
    } catch (e) {
      alert("Camera access denied! Please allow camera in browser settings.");
    }
  };

  const stopCamera = () => {
    if (videoRef.current?.srcObject) {
      videoRef.current.srcObject.getTracks().forEach(t => t.stop());
    }
    clearInterval(intervalRef.current);
    setActive(false);
    setResultFrame(null);
    setDetections([]);
  };

  const captureAndDetect = useCallback(async () => {
    if (!videoRef.current) return;
    const canvas = document.createElement('canvas');
    canvas.width = videoRef.current.videoWidth;
    canvas.height = videoRef.current.videoHeight;
    canvas.getContext('2d').drawImage(videoRef.current, 0, 0);
    canvas.toBlob(async (blob) => {
      const formData = new FormData();
      formData.append('frame', blob, 'frame.jpg');
      try {
        const res = await fetch(`${API}/detect/frame`, {
          method: 'POST', body: formData
        });
        const data = await res.json();
        setResultFrame(`data:image/jpeg;base64,${data.frame}`);
        setDetections(data.detections);
        if (data.weapon_found) {
          playAlertSound();
        }
      } catch (e) {}
    }, 'image/jpeg');
  }, []);

  useEffect(() => {
    if (active) {
      intervalRef.current = setInterval(captureAndDetect, 500);
    }
    return () => clearInterval(intervalRef.current);
  }, [active, captureAndDetect]);

  return (
    <div style={camStyles.container}>
      <h2 style={camStyles.title}>📷 Live Camera Detection</h2>
      <video ref={videoRef} autoPlay muted
        style={{
          width: '100%',
          borderRadius: 8,
          border: '2px solid #333',
          display: active ? 'block' : 'none'
        }} />
      {resultFrame && detections.length > 0 && (
        <img src={resultFrame} alt="live detection"
          style={{ ...camStyles.feed, marginTop: 8 }} />
      )}
      {!active && (
        <div style={camStyles.placeholder}>
          📷 Camera is off — Press Start to begin
        </div>
      )}
      <div style={camStyles.btnRow}>
        <button onClick={startCamera} disabled={active}
          style={{ ...camStyles.btn, background: active ? '#333' : '#44aa44' }}>
          ▶️ Start Camera
        </button>
        <button onClick={stopCamera} disabled={!active}
          style={{ ...camStyles.btn, background: !active ? '#333' : '#ff4444' }}>
          ⏹️ Stop Camera
        </button>
      </div>
      {active && (
        <div style={{
          ...camStyles.resultBox,
          border: detections.length > 0 ? '2px solid #ff4444' : '2px solid #44ff44',
          background: detections.length > 0 ? '#ff000022' : '#00ff0011'
        }}>
          {detections.length > 0 ? (
            <>
              <h3 style={{ color: '#ff4444', margin: '0 0 8px' }}>⚠️ WEAPON DETECTED!</h3>
              {detections.map((d, i) => (
                <p key={i} style={{ margin: '4px 0', color: '#ffaaaa' }}>
                  🔴 {d.label} — {(d.confidence * 100).toFixed(1)}% confidence
                </p>
              ))}
            </>
          ) : (
            <h3 style={{ color: '#44ff44', margin: 0 }}>✅ Safe — No Weapon Detected</h3>
          )}
        </div>
      )}
    </div>
  );
}

const camStyles = {
  container: { background: '#1a1a2e', borderRadius: 16, padding: 24, maxWidth: 600, margin: '0 auto 30px', border: '1px solid #333' },
  title: { textAlign: 'center', color: '#aaa', marginBottom: 16 },
  feed: { width: '100%', borderRadius: 8, border: '2px solid #333' },
  placeholder: { width: '100%', height: 200, background: '#0f0f1a', borderRadius: 8, display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#444', fontSize: 18, border: '2px dashed #333' },
  btnRow: { display: 'flex', gap: 10, marginTop: 12 },
  btn: { flex: 1, padding: 12, color: 'white', border: 'none', borderRadius: 8, cursor: 'pointer', fontWeight: 'bold', fontSize: 15 },
  resultBox: { marginTop: 12, padding: 16, borderRadius: 10, textAlign: 'center' }
};

// ═══════════════════════════════
// MAIN APP
// ═══════════════════════════════
export default function App() {
  const [file, setFile] = useState(null);
  const [fileType, setFileType] = useState("image");
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState(null);
  const [preview, setPreview] = useState(null);
  const [activeTab, setActiveTab] = useState("upload");
  const [stats, setStats] = useState({
    total: 0,
    weaponsFound: 0,
    safe: 0,
    weaponCounts: {}
  });
  const [history, setHistory] = useState([]);

  const handleFileChange = (e) => {
    const f = e.target.files[0];
    setFile(f);
    setResult(null);
    if (f && f.type.startsWith("image")) {
      setPreview(URL.createObjectURL(f));
    } else {
      setPreview(null);
    }
  };

  const handleUpload = async () => {
    if (!file) return alert("Please select a file first!");
    setLoading(true);
    setResult(null);
    const formData = new FormData();
    formData.append("file", file);
    try {
      const endpoint = fileType === "image" ? "/detect/image" : "/detect/video";
      const res = await axios.post(`${API}${endpoint}`, formData);
      setResult(res.data);

      // Alert sound
      if (res.data.weapon_found) {
        playAlertSound();
      }

      // Stats update
      setStats(prev => {
        const newCounts = { ...prev.weaponCounts };
        if (res.data.detections) {
          res.data.detections.forEach(d => {
            newCounts[d.label] = (newCounts[d.label] || 0) + 1;
          });
        }
        return {
          total: prev.total + 1,
          weaponsFound: prev.weaponsFound + (res.data.weapon_found ? 1 : 0),
          safe: prev.safe + (res.data.weapon_found ? 0 : 1),
          weaponCounts: newCounts
        };
      });

      // History update
      const newEntry = {
        id: Date.now(),
        time: new Date().toLocaleString(),
        type: fileType,
        fileName: file.name,
        weaponFound: res.data.weapon_found,
        detections: res.data.detections || [],
        resultImage: res.data.result_image || null
      };
      setHistory(prev => [newEntry, ...prev]);

    } catch (err) {
      alert("Error! Is the backend running?");
    }
    setLoading(false);
  };

  return (
    <div style={styles.container}>

      {/* HEADER */}
      <div style={styles.header}>
        <h1 style={styles.title}>🔫 Weapon Detection System</h1>
        <p style={styles.sub}>AI-Powered Security System | Final Year Project</p>
        <div style={styles.badges}>
          {["YOLOv8", "React", "Flask", "Computer Vision", "Live Camera"].map(b => (
            <span key={b} style={styles.badge}>{b}</span>
          ))}
        </div>
      </div>

      {/* TAB SWITCHER */}
      <div style={styles.tabRow}>
        <button onClick={() => setActiveTab("upload")}
          style={{ ...styles.tab, ...(activeTab === "upload" ? styles.activeTab : {}) }}>
          📁 Upload
        </button>
        <button onClick={() => setActiveTab("camera")}
          style={{ ...styles.tab, ...(activeTab === "camera" ? styles.activeTab : {}) }}>
          📷 Camera
        </button>
        <button onClick={() => setActiveTab("history")}
          style={{ ...styles.tab, ...(activeTab === "history" ? styles.activeTab : {}) }}>
          📋 History {history.length > 0 && `(${history.length})`}
        </button>
        <button onClick={() => setActiveTab("dashboard")}
          style={{ ...styles.tab, ...(activeTab === "dashboard" ? styles.activeTab : {}) }}>
          📊 Dashboard
        </button>
      </div>

      {/* UPLOAD TAB */}
      {activeTab === "upload" && (
        <div style={styles.card}>
          <h2 style={styles.cardTitle}>Upload Image or Video for Detection</h2>
          <div style={styles.toggle}>
            {["image", "video"].map(type => (
              <button key={type}
                onClick={() => { setFileType(type); setFile(null); setResult(null); setPreview(null); }}
                style={{ ...styles.toggleBtn, ...(fileType === type ? styles.activeBtn : {}) }}>
                {type === "image" ? "🖼️ Image Detection" : "🎥 Video Detection"}
              </button>
            ))}
          </div>

          <div style={styles.uploadBox}>
            <p style={styles.uploadText}>
              {fileType === "image" ? "📁 Select an image file (JPG, PNG, WEBP)" : "📁 Select a video file (MP4, AVI)"}
            </p>
            <input type="file"
              accept={fileType === "image" ? "image/*" : "video/*"}
              onChange={handleFileChange}
              style={styles.fileInput}
            />
          </div>

          {preview && (
            <div style={{ marginTop: 12 }}>
              <p style={{ color: "#888", fontSize: 13 }}>Preview:</p>
              <img src={preview} alt="preview"
                style={{ maxWidth: "100%", maxHeight: 200, borderRadius: 8, border: "1px solid #333" }} />
            </div>
          )}

          {file && <p style={styles.fileName}>✅ {file.name}</p>}

          <button onClick={handleUpload} disabled={loading}
            style={{ ...styles.btn, ...(loading ? styles.btnDisabled : {}) }}>
            {loading ? "⏳ AI Detecting... Please Wait" : "🚀 Detect Weapons Now"}
          </button>

          {/* Results */}
          {result && (
            <div style={{ marginTop: 20 }}>
              <div style={{
                padding: 16, borderRadius: 10, textAlign: 'center',
                background: result.weapon_found ? '#ff000022' : '#00ff0022',
                border: `2px solid ${result.weapon_found ? '#ff4444' : '#44ff44'}`
              }}>
                <h2 style={{ color: result.weapon_found ? '#ff4444' : '#44ff44', margin: 0 }}>
                  {result.weapon_found ? '⚠️ WEAPON DETECTED!' : '✅ No Weapon Found — Area is Safe!'}
                </h2>
              </div>

              {result.weapon_found && (
                <div style={{ marginTop: 12, padding: 12, background: '#ff880022', border: '1px solid #ff8800', borderRadius: 8, textAlign: 'center' }}>
                  <p style={{ color: '#ff8800', margin: 0 }}>🔊 Security Alert Sound Played!</p>
                </div>
              )}

              {fileType === "image" && result.result_image && (
                <img src={`${API}${result.result_image}`} alt="result"
                  style={{ maxWidth: "100%", borderRadius: 8, marginTop: 12, border: "2px solid #333" }} />
              )}

              {fileType === "video" && result.result_video && (
                <video controls style={{ maxWidth: "100%", borderRadius: 8, marginTop: 12 }}>
                  <source src={`${API}${result.result_video}`} />
                </video>
              )}

              {result.timestamps?.length > 0 && (
                <div style={{ marginTop: 16, padding: 16, background: '#0f0f1a', borderRadius: 10 }}>
                  <h3 style={{ color: '#aaa' }}>📍 Weapon Timestamps:</h3>
                  {result.timestamps.map((t, i) => (
                    <p key={i} style={{ color: '#ff8800' }}>🕐 {t.time}s — {t.label}</p>
                  ))}
                </div>
              )}

              {result.detections?.length > 0 && (
                <div style={{ marginTop: 12, padding: 16, background: '#0f0f1a', borderRadius: 10 }}>
                  <h3 style={{ color: '#aaa' }}>🎯 Detected Objects:</h3>
                  {result.detections.map((d, i) => (
                    <div key={i} style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 8 }}>
                      <span>🔴 {d.label}</span>
                      <div style={{ flex: 1, background: '#333', borderRadius: 10, height: 8 }}>
                        <div style={{ width: `${d.confidence * 100}%`, height: '100%', borderRadius: 10, background: d.confidence > 0.8 ? '#ff4444' : '#ff8800' }} />
                      </div>
                      <span>{(d.confidence * 100).toFixed(1)}%</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* CAMERA TAB */}
      {activeTab === "camera" && <LiveCamera />}

      {/* HISTORY TAB */}
      {activeTab === "history" && (
        <div style={styles.card}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 20 }}>
            <h2 style={{ color: '#aaa', margin: 0 }}>📋 Detection History</h2>
            {history.length > 0 && (
              <button onClick={() => setHistory([])}
                style={{ padding: '8px 16px', background: '#ff444433', border: '1px solid #ff4444', color: '#ff4444', borderRadius: 8, cursor: 'pointer' }}>
                🗑️ Clear All
              </button>
            )}
          </div>

          {history.length === 0 ? (
            <div style={{ textAlign: 'center', padding: 40, color: '#444' }}>
              <p style={{ fontSize: 40 }}>📭</p>
              <p>No detection history yet!</p>
              <p style={{ fontSize: 13 }}>Upload an image or video — history will appear here!</p>
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              {history.map((entry) => (
                <div key={entry.id} style={{
                  background: '#0f0f1a',
                  borderRadius: 10,
                  padding: 16,
                  border: `1px solid ${entry.weaponFound ? '#ff444455' : '#44ff4455'}`
                }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
                    <span style={{ color: entry.weaponFound ? '#ff4444' : '#44ff44', fontWeight: 'bold' }}>
                      {entry.weaponFound ? '⚠️ Weapon Detected' : '✅ Safe — No Weapon'}
                    </span>
                    <span style={{ color: '#555', fontSize: 12 }}>🕐 {entry.time}</span>
                  </div>

                  <div style={{ display: 'flex', gap: 8, marginBottom: 8 }}>
                    <span style={{ background: '#ffffff11', padding: '2px 10px', borderRadius: 20, fontSize: 12, color: '#aaa' }}>
                      {entry.type === 'image' ? '🖼️ Image' : '🎥 Video'}
                    </span>
                    <span style={{ background: '#ffffff11', padding: '2px 10px', borderRadius: 20, fontSize: 12, color: '#aaa' }}>
                      📄 {entry.fileName}
                    </span>
                  </div>

                  {entry.detections.length > 0 && (
                    <div style={{ marginTop: 8 }}>
                      {entry.detections.map((d, i) => (
                        <div key={i} style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 6 }}>
                          <span style={{ color: '#ffaaaa', fontSize: 13 }}>🔴 {d.label}</span>
                          <div style={{ flex: 1, background: '#333', borderRadius: 10, height: 6 }}>
                            <div style={{
                              width: `${d.confidence * 100}%`,
                              height: '100%',
                              borderRadius: 10,
                              background: d.confidence > 0.8 ? '#ff4444' : '#ff8800'
                            }} />
                          </div>
                          <span style={{ color: '#aaa', fontSize: 12, minWidth: 40 }}>
                            {(d.confidence * 100).toFixed(1)}%
                          </span>
                        </div>
                      ))}
                    </div>
                  )}

                  {entry.resultImage && (
                    <img src={`${API}${entry.resultImage}`} alt="detection"
                      style={{ width: '100%', borderRadius: 8, marginTop: 8, border: '1px solid #333' }} />
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* DASHBOARD TAB */}
      {activeTab === "dashboard" && (
        <div style={styles.card}>
          <h2 style={{ color: '#aaa', marginBottom: 24, textAlign: 'center' }}>
            📊 Detection Dashboard
          </h2>

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 12, marginBottom: 24 }}>
            <div style={{ background: '#0f0f1a', borderRadius: 12, padding: 20, textAlign: 'center', border: '1px solid #333' }}>
              <p style={{ color: '#888', fontSize: 13, margin: '0 0 8px' }}>Total Scans</p>
              <h2 style={{ color: 'white', margin: 0, fontSize: 36 }}>{stats.total}</h2>
              <p style={{ color: '#555', fontSize: 12, margin: '8px 0 0' }}>🔍 All Time</p>
            </div>
            <div style={{ background: '#0f0f1a', borderRadius: 12, padding: 20, textAlign: 'center', border: '1px solid #ff444455' }}>
              <p style={{ color: '#888', fontSize: 13, margin: '0 0 8px' }}>Weapons Found</p>
              <h2 style={{ color: '#ff4444', margin: 0, fontSize: 36 }}>{stats.weaponsFound}</h2>
              <p style={{ color: '#555', fontSize: 12, margin: '8px 0 0' }}>⚠️ Detected</p>
            </div>
            <div style={{ background: '#0f0f1a', borderRadius: 12, padding: 20, textAlign: 'center', border: '1px solid #44ff4455' }}>
              <p style={{ color: '#888', fontSize: 13, margin: '0 0 8px' }}>Safe Scans</p>
              <h2 style={{ color: '#44ff44', margin: 0, fontSize: 36 }}>{stats.safe}</h2>
              <p style={{ color: '#555', fontSize: 12, margin: '8px 0 0' }}>✅ Clear</p>
            </div>
          </div>

          {stats.total > 0 && (
            <div style={{ background: '#0f0f1a', borderRadius: 12, padding: 20, marginBottom: 20, border: '1px solid #333' }}>
              <p style={{ color: '#aaa', marginBottom: 12 }}>🛡️ Safety Rate</p>
              <div style={{ background: '#333', borderRadius: 10, height: 20, overflow: 'hidden' }}>
                <div style={{
                  width: `${(stats.safe / stats.total) * 100}%`,
                  height: '100%',
                  background: 'linear-gradient(90deg, #44ff44, #00aa00)',
                  borderRadius: 10,
                  transition: 'width 0.5s'
                }} />
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: 8 }}>
                <span style={{ color: '#44ff44', fontSize: 13 }}>Safe: {((stats.safe / stats.total) * 100).toFixed(1)}%</span>
                <span style={{ color: '#ff4444', fontSize: 13 }}>Threat: {((stats.weaponsFound / stats.total) * 100).toFixed(1)}%</span>
              </div>
            </div>
          )}

          {Object.keys(stats.weaponCounts).length > 0 && (
            <div style={{ background: '#0f0f1a', borderRadius: 12, padding: 20, border: '1px solid #333' }}>
              <p style={{ color: '#aaa', marginBottom: 16 }}>🔫 Detected Weapon Types</p>
              {Object.entries(stats.weaponCounts)
                .sort((a, b) => b[1] - a[1])
                .map(([weapon, count]) => (
                  <div key={weapon} style={{ marginBottom: 12 }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 4 }}>
                      <span style={{ color: '#ffaaaa', fontSize: 14 }}>🔴 {weapon}</span>
                      <span style={{ color: '#aaa', fontSize: 14 }}>{count}x detected</span>
                    </div>
                    <div style={{ background: '#333', borderRadius: 10, height: 8 }}>
                      <div style={{
                        width: `${(count / Math.max(...Object.values(stats.weaponCounts))) * 100}%`,
                        height: '100%',
                        background: 'linear-gradient(90deg, #ff4444, #cc0000)',
                        borderRadius: 10,
                        transition: 'width 0.5s'
                      }} />
                    </div>
                  </div>
                ))}
            </div>
          )}

          {stats.total === 0 && (
            <div style={{ textAlign: 'center', padding: 40, color: '#444' }}>
              <p style={{ fontSize: 40 }}>📊</p>
              <p>No data available yet!</p>
              <p style={{ fontSize: 13 }}>Run some detections first to see statistics here!</p>
            </div>
          )}

          {stats.total > 0 && (
            <button
              onClick={() => setStats({ total: 0, weaponsFound: 0, safe: 0, weaponCounts: {} })}
              style={{ width: '100%', marginTop: 16, padding: 12, background: '#ff444422', border: '1px solid #ff4444', color: '#ff4444', borderRadius: 8, cursor: 'pointer', fontSize: 14 }}>
              🗑️ Reset Dashboard
            </button>
          )}
        </div>
      )}

      {/* FOOTER */}
      <div style={styles.footer}>
        <p>My Final Year Project | Software Engineering | Batch 2022-2026</p>
        <p style={{ fontSize: 12, color: '#555' }}>Powered by YOLOv8 + Roboflow + React + Flask</p>
      </div>
    </div>
  );
}

const styles = {
  container: { minHeight: "100vh", background: "#0a0a14", color: "white", fontFamily: "'Segoe UI', Arial", padding: "20px" },
  header: { textAlign: "center", marginBottom: 24, padding: "30px 20px", background: "linear-gradient(135deg, #1a1a2e, #16213e)", borderRadius: 16, border: "1px solid #333" },
  title: { fontSize: 36, color: "#ff4444", marginBottom: 8, textShadow: "0 0 20px #ff444455" },
  sub: { color: "#aaa", fontSize: 16, marginBottom: 16 },
  badges: { display: "flex", gap: 8, justifyContent: "center", flexWrap: "wrap" },
  badge: { background: "#ff444422", border: "1px solid #ff4444", color: "#ff8888", padding: "4px 12px", borderRadius: 20, fontSize: 12 },
  tabRow: { display: "flex", gap: 8, maxWidth: 600, margin: "0 auto 20px", flexWrap: "wrap" },
  tab: { flex: 1, padding: "12px", borderRadius: 10, border: "2px solid #444", background: "transparent", color: "white", cursor: "pointer", fontSize: 13, fontWeight: "bold" },
  activeTab: { background: "#ff4444", borderColor: "#ff4444", boxShadow: "0 0 15px #ff444455" },
  card: { background: "#1a1a2e", borderRadius: 16, padding: 30, maxWidth: 600, margin: "0 auto 30px", border: "1px solid #333" },
  cardTitle: { textAlign: "center", color: "#aaa", marginBottom: 20 },
  toggle: { display: "flex", gap: 10, justifyContent: "center", marginBottom: 20 },
  toggleBtn: { padding: "12px 24px", borderRadius: 10, border: "2px solid #444", background: "transparent", color: "white", cursor: "pointer", fontSize: 15 },
  activeBtn: { background: "#ff4444", borderColor: "#ff4444" },
  uploadBox: { background: "#0f0f1a", border: "2px dashed #333", borderRadius: 12, padding: 20, textAlign: "center", marginBottom: 12 },
  uploadText: { color: "#666", marginBottom: 12, fontSize: 14 },
  fileInput: { width: "100%", padding: 10, background: "transparent", color: "white", border: "none", cursor: "pointer" },
  fileName: { color: "#44ff44", fontSize: 14, textAlign: "center" },
  btn: { width: "100%", padding: "16px", background: "linear-gradient(135deg, #ff4444, #cc0000)", color: "white", border: "none", borderRadius: 10, fontSize: 18, cursor: "pointer", marginTop: 16, fontWeight: "bold" },
  btnDisabled: { background: "#444", cursor: "not-allowed" },
  footer: { textAlign: "center", color: "#444", fontSize: 14, marginTop: 20, paddingTop: 20, borderTop: "1px solid #222" }
};