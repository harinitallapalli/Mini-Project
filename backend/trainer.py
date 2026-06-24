import os
import shutil
import yaml
from ultralytics import YOLO

def main():
    # 1. Paths resolution
    backend_dir = os.path.dirname(os.path.abspath(__file__))
    workspace_dir = os.path.dirname(backend_dir)
    datasets_dir = os.path.join(workspace_dir, "datasets")
    data_yaml_path = os.path.join(datasets_dir, "data.yaml")
    models_dir = os.path.join(backend_dir, "models")
    
    os.makedirs(models_dir, exist_ok=True)
    
    print(f"Workspace Dir: {workspace_dir}")
    print(f"Datasets Dir: {datasets_dir}")
    print(f"YAML Path: {data_yaml_path}")
    
    # 2. Fix data.yaml paths programmatically to use absolute paths
    # This prevents YOLOv8 from failing to locate image directories.
    if os.path.exists(data_yaml_path):
        with open(data_yaml_path, 'r') as f:
            data = yaml.safe_load(f) or {}
        
        # Override paths to be absolute
        data['path'] = os.path.abspath(datasets_dir)
        data['train'] = 'train/images'
        data['val'] = 'valid/images'
        data['test'] = 'test/images'
        
        # Save fixed data.yaml
        fixed_yaml_path = os.path.join(backend_dir, "data_resolved.yaml")
        with open(fixed_yaml_path, 'w') as f:
            yaml.safe_dump(data, f)
        print(f"Created resolved data configuration at: {fixed_yaml_path}")
    else:
        raise FileNotFoundError(f"data.yaml not found at {data_yaml_path}")

    # 3. Load YOLOv8n pretrained model
    print("Loading pretrained YOLOv8n model...")
    model = YOLO("yolov8n.pt")

    # 4. Train the model
    print("Starting YOLOv8 training for 50 epochs...")
    results = model.train(
        data=fixed_yaml_path,
        epochs=50,
        imgsz=640,
        batch=-1,  # YOLO auto batch
        project=os.path.join(backend_dir, "runs"),
        name="predictsafe_train",
        exist_ok=True
    )
    
    print("Training finished. Copying best weights to models/best.pt...")
    
    # 5. Locate and copy best weights
    best_weights_src = os.path.join(backend_dir, "runs", "predictsafe_train", "weights", "best.pt")
    best_weights_dst = os.path.join(models_dir, "best.pt")
    
    # Also save in backend/best.pt if requested in project structure
    root_best_weights_dst = os.path.join(backend_dir, "best.pt")
    
    if os.path.exists(best_weights_src):
        shutil.copy(best_weights_src, best_weights_dst)
        shutil.copy(best_weights_src, root_best_weights_dst)
        print(f"Saved best model weights to:\n  - {best_weights_dst}\n  - {root_best_weights_dst}")
    else:
        print(f"Warning: could not find trained weights at {best_weights_src}")

    # 6. Print and save metrics
    print("\nTraining Metrics:")
    metrics = {
        "Precision": results.results_dict.get("metrics/precision(B)", 0.0),
        "Recall": results.results_dict.get("metrics/recall(B)", 0.0),
        "mAP50": results.results_dict.get("metrics/mAP50(B)", 0.0),
        "mAP50-95": results.results_dict.get("metrics/mAP50-95(B)", 0.0)
    }
    
    for metric_name, val in metrics.items():
        print(f"  {metric_name}: {val:.4f}")
        
    # Save training metrics to a text file
    metrics_path = os.path.join(backend_dir, "training_metrics.txt")
    with open(metrics_path, "w") as f:
        for metric_name, val in metrics.items():
            f.write(f"{metric_name}: {val:.4f}\n")
    print(f"Saved training metrics to: {metrics_path}")

if __name__ == "__main__":
    main()
