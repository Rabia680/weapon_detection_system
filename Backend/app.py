from flask import Flask, request, jsonify, send_file
from flask_cors import CORS
from ultralytics import YOLO
import cv2
import os
import uuid

app = Flask(__name__)
CORS(app)

UPLOAD_FOLDER = 'uploads'
os.makedirs(UPLOAD_FOLDER, exist_ok=True)

model = YOLO('best.pt')

# ───── IMAGE DETECTION ─────
@app.route('/detect/image', methods=['POST'])
def detect_image():
    file = request.files['file']
    filename = f"{uuid.uuid4()}.jpg"
    filepath = os.path.join(UPLOAD_FOLDER, filename)
    file.save(filepath)

    results = model(filepath)[0]
    img = cv2.imread(filepath)
    detections = []

    for box in results.boxes:
        x1, y1, x2, y2 = map(int, box.xyxy[0])
        conf = float(box.conf[0])
        cls = int(box.cls[0])
        label = model.names[cls]

        cv2.rectangle(img, (x1, y1), (x2, y2), (0, 0, 255), 2)
        cv2.putText(img, f'{label} {conf:.2f}', (x1, y1-10),
                    cv2.FONT_HERSHEY_SIMPLEX, 0.7, (0, 0, 255), 2)

        detections.append({'label': label, 'confidence': round(conf, 2)})

    result_filename = f"result_{filename}"
    result_path = os.path.join(UPLOAD_FOLDER, result_filename)
    cv2.imwrite(result_path, img)

    return jsonify({
        'result_image': f'/result/{result_filename}',
        'detections': detections,
        'weapon_found': len(detections) > 0
    })

# ───── VIDEO DETECTION ─────
@app.route('/detect/video', methods=['POST'])
def detect_video():
    file = request.files['file']
    filename = f"{uuid.uuid4()}.mp4"
    filepath = os.path.join(UPLOAD_FOLDER, filename)
    file.save(filepath)

    cap = cv2.VideoCapture(filepath)
    fps = cap.get(cv2.CAP_PROP_FPS)
    w = int(cap.get(cv2.CAP_PROP_FRAME_WIDTH))
    h = int(cap.get(cv2.CAP_PROP_FRAME_HEIGHT))

    result_filename = f"result_{filename}"
    result_path = os.path.join(UPLOAD_FOLDER, result_filename)
    out = cv2.VideoWriter(result_path, cv2.VideoWriter_fourcc(*'mp4v'), fps, (w, h))

    weapon_timestamps = []
    frame_num = 0

    while True:
        ret, frame = cap.read()
        if not ret:
            break

        results = model(frame)[0]

        for box in results.boxes:
            x1, y1, x2, y2 = map(int, box.xyxy[0])
            conf = float(box.conf[0])
            cls = int(box.cls[0])
            label = model.names[cls]

            cv2.rectangle(frame, (x1, y1), (x2, y2), (0, 0, 255), 2)
            cv2.putText(frame, f'{label} {conf:.2f}', (x1, y1-10),
                        cv2.FONT_HERSHEY_SIMPLEX, 0.7, (0, 0, 255), 2)

            timestamp = round(frame_num / fps, 2)
            if not weapon_timestamps or weapon_timestamps[-1]['time'] != timestamp:
                weapon_timestamps.append({'time': timestamp, 'label': label})

        out.write(frame)
        frame_num += 1

    cap.release()
    out.release()

    return jsonify({
        'result_video': f'/result/{result_filename}',
        'timestamps': weapon_timestamps,
        'weapon_found': len(weapon_timestamps) > 0
    })

# ───── RESULT FILE SERVE ─────
@app.route('/result/<filename>')
def get_result(filename):
    return send_file(os.path.join(UPLOAD_FOLDER, filename))

# ───── LIVE CAMERA FRAME DETECTION ─────
@app.route('/detect/frame', methods=['POST'])
def detect_frame():
    file = request.files['frame']
    img_bytes = file.read()
    import numpy as np
    nparr = np.frombuffer(img_bytes, np.uint8)
    frame = cv2.imdecode(nparr, cv2.IMREAD_COLOR)
    
    results = model(frame)[0]
    detections = []
    
    for box in results.boxes:
        x1, y1, x2, y2 = map(int, box.xyxy[0])
        conf = float(box.conf[0])
        cls = int(box.cls[0])
        label = model.names[cls]
        cv2.rectangle(frame, (x1, y1), (x2, y2), (0, 0, 255), 2)
        cv2.putText(frame, f'{label} {conf:.2f}', (x1, y1-10),
                    cv2.FONT_HERSHEY_SIMPLEX, 0.7, (0, 0, 255), 2)
        detections.append({'label': label, 'confidence': round(conf, 2)})
    
    _, buffer = cv2.imencode('.jpg', frame)
    import base64
    frame_b64 = base64.b64encode(buffer).decode('utf-8')
    
    return jsonify({
        'frame': frame_b64,
        'detections': detections,
        'weapon_found': len(detections) > 0
    })

if __name__ == '__main__':
    app.run(debug=True, port=5000)