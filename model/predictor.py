# model/predictor.py
import os
import gc
import base64
import cv2
import numpy as np

try:
    import onnxruntime as ort
except ImportError:
    ort = None

# Pemetaan ID atau nama kelas standar RDD/YOLO ke label yang mudah dipahami
CLASS_NAMES = {
    0: 'D00',
    1: 'D10',
    2: 'D20',
    3: 'D40',
}

CLASS_MAPPING = {
    0: 'D00 Retak Memanjang',
    1: 'D10 Retak Melintang',
    2: 'D20 Retak Buaya',
    3: 'D40 Lubang Jalan',
    '0': 'D00 Retak Memanjang',
    '1': 'D10 Retak Melintang',
    '2': 'D20 Retak Buaya',
    '3': 'D40 Lubang Jalan',
    'D00': 'D00 Retak Memanjang',
    'D10': 'D10 Retak Melintang',
    'D20': 'D20 Retak Buaya',
    'D40': 'D40 Lubang Jalan',
    'pothole': 'D40 Lubang Jalan',
    'alligator': 'D20 Retak Buaya',
    'longitudinal': 'D00 Retak Memanjang',
    'transverse': 'D10 Retak Melintang'
}


def _letterbox(im, new_shape=(640, 640), color=(114, 114, 114)):
    """Resize gambar dengan menjaga rasio aspek + padding abu-abu (standar YOLO)."""
    shape = im.shape[:2]  # [h, w]
    r = min(new_shape[0] / shape[0], new_shape[1] / shape[1])
    new_unpad = (int(round(shape[1] * r)), int(round(shape[0] * r)))
    dw = (new_shape[1] - new_unpad[0]) / 2.0
    dh = (new_shape[0] - new_unpad[1]) / 2.0

    if shape[::-1] != new_unpad:
        im = cv2.resize(im, new_unpad, interpolation=cv2.INTER_LINEAR)

    top, bottom = int(round(dh - 0.1)), int(round(dh + 0.1))
    left, right = int(round(dw - 0.1)), int(round(dw + 0.1))
    im = cv2.copyMakeBorder(im, top, bottom, left, right, cv2.BORDER_CONSTANT, value=color)
    return im, r, (dw, dh)


class RoadAIDetector:
    def __init__(self):
        base_dir = os.path.dirname(os.path.abspath(__file__))

        weights_path = os.path.join(base_dir, 'weights', 'best.onnx')
        if not os.path.exists(weights_path):
            weights_path = os.path.join(base_dir, 'best.onnx')

        self.backend = None
        self.session = None
        self.input_name = None
        self.net = None
        self.imgsz = (640, 640)
        self.names = dict(CLASS_NAMES)

        if not os.path.exists(weights_path):
            print("==================================================")
            print(f"[AI ERROR] File best.onnx TIDAK DITEMUKAN di:")
            print(f"--> {weights_path}")
            print("==================================================")
            return

        if ort is not None:
            try:
                opts = ort.SessionOptions()
                opts.intra_op_num_threads = 1
                opts.inter_op_num_threads = 1
                opts.execution_mode = ort.ExecutionMode.ORT_SEQUENTIAL
                opts.graph_optimization_level = ort.GraphOptimizationLevel.ORT_ENABLE_ALL
                self.session = ort.InferenceSession(weights_path, opts, providers=['CPUExecutionProvider'])
                self.input_name = self.session.get_inputs()[0].name
                self.backend = 'onnxruntime'
                print("==================================================")
                print(f"[AI SUCCESS] Model ONNX berhasil dimuat (onnxruntime):")
                print(f"--> {weights_path}")
                print(f"[AI INFO] Daftar kelas model: {self.names}")
                print("==================================================")
                return
            except Exception as e:
                print(f"[AI WARN] Gagal memuat via onnxruntime, mencoba OpenCV DNN: {e}")

        try:
            self.net = cv2.dnn.readNetFromONNX(weights_path)
            self.backend = 'opencv_dnn'
            print("==================================================")
            print(f"[AI SUCCESS] Model ONNX berhasil dimuat (OpenCV DNN):")
            print(f"--> {weights_path}")
            print(f"[AI INFO] Daftar kelas model: {self.names}")
            print("==================================================")
        except Exception as e:
            print(f"[AI ERROR] Gagal inisialisasi model ONNX: {e}")

    def _run_raw_inference(self, img_cv, conf_thres=0.15, iou_thres=0.7):
        h, w = img_cv.shape[:2]
        inp, r, (dw, dh) = _letterbox(img_cv, self.imgsz)

        if self.backend == 'onnxruntime':
            rgb = cv2.cvtColor(inp, cv2.COLOR_BGR2RGB)
            blob = np.transpose(rgb, (2, 0, 1)).astype(np.float32) / 255.0
            blob = np.expand_dims(blob, axis=0)
            out = self.session.run(None, {self.input_name: blob})[0][0]
        else:
            blob = cv2.dnn.blobFromImage(inp, scalefactor=1.0 / 255.0, size=self.imgsz, swapRB=True, crop=False)
            self.net.setInput(blob)
            out = self.net.forward()[0]

        preds = out.T  # (8400, 8): [cx, cy, w, h, cls0, cls1, cls2, cls3]
        boxes_xywh = preds[:, :4]
        scores_all = preds[:, 4:]

        class_ids = np.argmax(scores_all, axis=1)
        confs = scores_all[np.arange(len(preds)), class_ids]
        mask = confs >= conf_thres
        if not np.any(mask):
            return []

        boxes_xywh = boxes_xywh[mask]
        confs = confs[mask]
        class_ids = class_ids[mask]

        x1 = np.clip((boxes_xywh[:, 0] - boxes_xywh[:, 2] / 2.0 - dw) / r, 0, w)
        y1 = np.clip((boxes_xywh[:, 1] - boxes_xywh[:, 3] / 2.0 - dh) / r, 0, h)
        x2 = np.clip((boxes_xywh[:, 0] + boxes_xywh[:, 2] / 2.0 - dw) / r, 0, w)
        y2 = np.clip((boxes_xywh[:, 1] + boxes_xywh[:, 3] / 2.0 - dh) / r, 0, h)

        # Class-aware NMS (setara default Ultralytics)
        max_wh = 7680
        offsets = class_ids * max_wh
        nms_boxes = np.column_stack([x1 + offsets, y1 + offsets, x2 - x1, y2 - y1]).tolist()
        idxs = cv2.dnn.NMSBoxes(nms_boxes, confs.tolist(), conf_thres, iou_thres)

        parsed = []
        if len(idxs) > 0:
            for i in idxs.flatten():
                parsed.append((
                    int(class_ids[i]),
                    float(confs[i]),
                    int(x1[i]),
                    int(y1[i]),
                    int(x2[i]),
                    int(y2[i]),
                ))

        del blob, out, preds
        gc.collect()
        return parsed

    def predict_from_base64(self, b64_str):
        if not self.backend:
            print("[AI WARN] Model ONNX belum siap atau file best.onnx tidak ada.")
            return {
                "status": "error",
                "annotated_photo": b64_str,
                "overall_severity": "Sedang",
                "detections": []
            }

        raw_b64 = b64_str.split(",", 1)[1] if "," in b64_str else b64_str
        img_bytes = base64.b64decode(raw_b64)
        nparr = np.frombuffer(img_bytes, np.uint8)
        img_cv = cv2.imdecode(nparr, cv2.IMREAD_COLOR)

        if img_cv is None:
            return {
                "status": "error",
                "annotated_photo": b64_str,
                "overall_severity": "Sedang",
                "detections": []
            }

        h, w, _ = img_cv.shape
        raw_boxes = self._run_raw_inference(img_cv, conf_thres=0.15, iou_thres=0.7)

        detections = []
        highest_sev = "Ringan"
        annotated_img = img_cv.copy()

        for cls_id, conf_val, x1, y1, x2, y2 in raw_boxes:
            raw_name = self.names.get(cls_id, str(cls_id))
            conf_pct = int(conf_val * 100)
            label_text = CLASS_MAPPING.get(cls_id, CLASS_MAPPING.get(raw_name, str(raw_name)))
            display_text = f"{label_text} {conf_pct}%"

            sev = "Sedang"
            if any(k in label_text.lower() for k in ['d40', 'lubang', 'pothole', 'd20', 'buaya', 'alligator']):
                sev = "Berat"
                highest_sev = "Berat"
            elif highest_sev != "Berat":
                highest_sev = "Sedang"

            box_color = (37, 38, 220) if sev == 'Berat' else (11, 158, 245)
            cv2.rectangle(annotated_img, (x1, y1), (x2, y2), box_color, 3)

            font_scale = max(0.5, min(w, h) / 1000)
            thickness = max(1, int(font_scale * 2))
            (tw, th), _ = cv2.getTextSize(display_text, cv2.FONT_HERSHEY_SIMPLEX, font_scale, thickness)

            label_y1 = max(0, y1 - th - 12)
            label_y2 = y1
            cv2.rectangle(annotated_img, (x1, label_y1), (x1 + tw + 10, label_y2), box_color, -1)
            cv2.putText(annotated_img, display_text, (x1 + 5, label_y2 - 6),
                        cv2.FONT_HERSHEY_SIMPLEX, font_scale, (255, 255, 255), thickness, cv2.LINE_AA)

            detections.append({
                "cls": raw_name,
                "label": label_text,
                "confidence": conf_pct,
                "box": {
                    "top": round((y1 / h) * 100, 2),
                    "left": round((x1 / w) * 100, 2),
                    "w": round(((x2 - x1) / w) * 100, 2),
                    "h": round(((y2 - y1) / h) * 100, 2)
                }
            })

        if len(detections) > 0:
            _, buffer = cv2.imencode('.jpg', annotated_img, [int(cv2.IMWRITE_JPEG_QUALITY), 88])
            encoded_str = base64.b64encode(buffer).decode('utf-8')
            annotated_b64 = f"data:image/jpeg;base64,{encoded_str}"
            print(f"[AI SUCCESS] Berhasil menandai {len(detections)} kerusakan jalan pada citra!")
        else:
            annotated_b64 = b64_str
            print("[AI INFO] Tidak ada kerusakan jalan yang terdeteksi pada ambang batas saat ini.")

        return {
            "status": "done",
            "verified": False,
            "overall_severity": highest_sev if len(detections) > 0 else "Ringan",
            "detections": detections,
            "annotated_photo": annotated_b64
        }


# Inisialisasi instance singleton saat server start
detector = RoadAIDetector()
