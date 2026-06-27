import os
# pyrefly: ignore [missing-import]
import cv2
import argparse
import json
# pyrefly: ignore [missing-import]
from ultralytics import YOLO

def test_image(model, image_path, output_dir):
    print(f"Testing single image: {image_path}")
    image = cv2.imread(image_path)
    if image is None:
        print(f"Error: Could not read image at {image_path}")
        return
        
    results = model(image)[0]
    detections = []
    
    for box in results.boxes:
        cls_id = int(box.cls[0])
        conf = float(box.conf[0])
        xyxy = box.xyxy[0].tolist()
        x1, y1, x2, y2 = map(int, xyxy)
        label = model.names[cls_id]
        
        detections.append({
            "class": label,
            "confidence": round(conf, 4),
            "bbox": [x1, y1, x2, y2]
        })
        
        # Draw bounding boxes and labels
        color = (0, 0, 255) if label.lower() == "fire" else (0, 165, 255)
        cv2.rectangle(image, (x1, y1), (x2, y2), color, 2)
        cv2.putText(image, f"{label} {conf:.2f}", (x1, y1 - 10), cv2.FONT_HERSHEY_SIMPLEX, 0.5, color, 2)

    print("Detections Output JSON:")
    print(json.dumps(detections, indent=4))
    
    # Save prediction screenshot
    os.makedirs(output_dir, exist_ok=True)
    filename = os.path.basename(image_path)
    save_path = os.path.join(output_dir, f"test_pred_{filename}")
    cv2.imwrite(save_path, image)
    print(f"Prediction image saved to: {save_path}")

def test_video(model, video_path, output_dir):
    print(f"Testing video: {video_path}")
    cap = cv2.VideoCapture(video_path)
    if not cap.isOpened():
        print(f"Error: Could not open video at {video_path}")
        return
        
    # Get video properties
    width = int(cap.get(cv2.CAP_PROP_FRAME_WIDTH))
    height = int(cap.get(cv2.CAP_PROP_FRAME_HEIGHT))
    fps = int(cap.get(cv2.CAP_PROP_FPS))
    
    os.makedirs(output_dir, exist_ok=True)
    save_path = os.path.join(output_dir, f"test_pred_{os.path.basename(video_path)}")
    out = cv2.VideoWriter(save_path, cv2.VideoWriter_fourcc(*'mp4v'), fps, (width, height))
    
    frame_count = 0
    while cap.isOpened():
        ret, frame = cap.read()
        if not ret:
            break
            
        results = model(frame, verbose=False)[0]
        for box in results.boxes:
            cls_id = int(box.cls[0])
            conf = float(box.conf[0])
            xyxy = box.xyxy[0].tolist()
            x1, y1, x2, y2 = map(int, xyxy)
            label = model.names[cls_id]
            
            color = (0, 0, 255) if label.lower() == "fire" else (0, 165, 255)
            cv2.rectangle(frame, (x1, y1), (x2, y2), color, 2)
            cv2.putText(frame, f"{label} {conf:.2f}", (x1, y1 - 10), cv2.FONT_HERSHEY_SIMPLEX, 0.5, color, 2)
            
        out.write(frame)
        frame_count += 1
        if frame_count % 30 == 0:
            print(f"Processed {frame_count} frames...")
            
    cap.release()
    out.release()
    print(f"Processed video prediction saved to: {save_path}")

def test_webcam(model):
    print("Testing live webcam stream... Press 'q' to quit.")
    cap = cv2.VideoCapture(0)
    if not cap.isOpened():
        print("Error: Could not access webcam device 0.")
        return
        
    while True:
        ret, frame = cap.read()
        if not ret:
            print("Error reading frame.")
            break
            
        results = model(frame, verbose=False)[0]
        for box in results.boxes:
            cls_id = int(box.cls[0])
            conf = float(box.conf[0])
            xyxy = box.xyxy[0].tolist()
            x1, y1, x2, y2 = map(int, xyxy)
            label = model.names[cls_id]
            
            color = (0, 0, 255) if label.lower() == "fire" else (0, 165, 255)
            cv2.rectangle(frame, (x1, y1), (x2, y2), color, 2)
            cv2.putText(frame, f"{label} {conf:.2f}", (x1, y1 - 10), cv2.FONT_HERSHEY_SIMPLEX, 0.5, color, 2)
            
        cv2.imshow("PredictSafe Live Test", frame)
        if cv2.waitKey(1) & 0xFF == ord('q'):
            break
            
    cap.release()
    cv2.destroyAllWindows()
    print("Webcam test closed.")

def main():
    parser = argparse.ArgumentParser(description="PredictSafe YOLOv8 Testing Script")
    parser.add_argument("--model", type=str, default="models/best.pt", help="Path to best.pt weights")
    parser.add_argument("--image", type=str, help="Path to a single image file to test")
    parser.add_argument("--video", type=str, help="Path to a video file to test")
    parser.add_argument("--webcam", action="store_true", help="Start webcam live test")
    parser.add_argument("--output-dir", type=str, default="predictions", help="Directory to save test outputs")
    
    args = parser.parse_args()
    
    # Load model
    model_path = args.model
    if not os.path.exists(model_path):
        print(f"Warning: Model weights not found at {model_path}. Trying yolov8n.pt...")
        model_path = "yolov8n.pt"
        
    print(f"Initializing YOLO model: {model_path}")
    model = YOLO(model_path)
    
    if args.image:
        test_image(model, args.image, args.output_dir)
    elif args.video:
        test_video(model, args.video, args.output_dir)
    elif args.webcam:
        test_webcam(model)
    else:
        print("Please specify a test mode: --image, --video, or --webcam.")
        parser.print_help()

if __name__ == "__main__":
    main()
