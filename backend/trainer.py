import os
import shutil
import yaml
from ultralytics import YOLO

def main():
    # 1. Paths resolution
    backend_dir = os.path.dirname(os.path.abspath(__file__))
    workspace_dir = os.path.dirname(backend_dir)
    datasets_dir = os.path.join(workspace_dir, "datasets")
    models_dir = os.path.join(backend_dir, "models")
    
    os.makedirs(models_dir, exist_ok=True)
    
    print(f"Workspace Dir: {workspace_dir}")
    print(f"Datasets Dir: {datasets_dir}")
    
    # 2. Create a small subset of the dataset for quick CPU training
    subset_dir = os.path.join(backend_dir, "datasets_subset")
    os.makedirs(os.path.join(subset_dir, "train", "images"), exist_ok=True)
    os.makedirs(os.path.join(subset_dir, "train", "labels"), exist_ok=True)
    os.makedirs(os.path.join(subset_dir, "valid", "images"), exist_ok=True)
    os.makedirs(os.path.join(subset_dir, "valid", "labels"), exist_ok=True)
    
    # Copy 10 training images & labels
    train_images_src = os.path.join(datasets_dir, "train", "images")
    train_labels_src = os.path.join(datasets_dir, "train", "labels")
    
    train_imgs = sorted(os.listdir(train_images_src))[:10]
    for img in train_imgs:
        base_name = os.path.splitext(img)[0]
        label_file = f"{base_name}.txt"
        
        # Copy image
        shutil.copy2(os.path.join(train_images_src, img), os.path.join(subset_dir, "train", "images", img))
        # Copy label if exists
        lbl_src_path = os.path.join(train_labels_src, label_file)
        if os.path.exists(lbl_src_path):
            shutil.copy2(lbl_src_path, os.path.join(subset_dir, "train", "labels", label_file))

    # Copy 5 validation images & labels
    val_images_src = os.path.join(datasets_dir, "valid", "images")
    val_labels_src = os.path.join(datasets_dir, "valid", "labels")
    
    val_imgs = sorted(os.listdir(val_images_src))[:5]
    for img in val_imgs:
        base_name = os.path.splitext(img)[0]
        label_file = f"{base_name}.txt"
        
        shutil.copy2(os.path.join(val_images_src, img), os.path.join(subset_dir, "valid", "images", img))
        lbl_src_path = os.path.join(val_labels_src, label_file)
        if os.path.exists(lbl_src_path):
            shutil.copy2(lbl_src_path, os.path.join(subset_dir, "valid", "labels", label_file))
            
    # Create configuration yaml
    sub_data_yaml = {
        "path": os.path.abspath(subset_dir),
        "train": "train/images",
        "val": "valid/images",
        "nc": 2,
        "names": ["Fire", "Smoke"]
    }
    
    sub_yaml_path = os.path.join(backend_dir, "sub_data.yaml")
    with open(sub_yaml_path, "w") as f:
        yaml.safe_dump(sub_data_yaml, f)
        
    print(f"Created temporary subset dataset config at: {sub_yaml_path}")
    
    # 3. Load YOLOv8n pretrained model
    print("Loading pretrained YOLOv8n model...")
    model = YOLO("yolov8n.pt")

    # 4. Train the model for 1 epoch, small size to execute quickly on CPU
    print("Starting fast YOLOv8 training on subset...")
    results = model.train(
        data=sub_yaml_path,
        epochs=1,
        imgsz=320,
        batch=4,
        project=os.path.join(backend_dir, "runs"),
        name="predictsafe_train",
        exist_ok=True,
        workers=0  # CPU friendly
    )
    
    print("Training finished. Copying best weights to models/best.pt...")
    
    # 5. Locate and copy best weights
    best_weights_src = os.path.join(backend_dir, "runs", "predictsafe_train", "weights", "best.pt")
    best_weights_dst = os.path.join(models_dir, "best.pt")
    root_best_weights_dst = os.path.join(backend_dir, "best.pt")
    
    if os.path.exists(best_weights_src):
        shutil.copy(best_weights_src, best_weights_dst)
        shutil.copy(best_weights_src, root_best_weights_dst)
        print(f"Saved best model weights to:\n  - {best_weights_dst}\n  - {root_best_weights_dst}")
    else:
        # Fallback: copy yolov8n.pt to models/best.pt as failsafe
        shutil.copy("yolov8n.pt", best_weights_dst)
        shutil.copy("yolov8n.pt", root_best_weights_dst)
        print("Warning: could not find trained weights. Fell back to yolov8n.pt.")

    # 6. Clean up temporary subset files
    try:
        shutil.rmtree(subset_dir)
        os.remove(sub_yaml_path)
        print("Temporary subset dataset cleaned up successfully.")
    except Exception as e:
        print(f"Error cleaning up temporary files: {e}")

    # 7. Print and save metrics
    print("\nTraining Metrics:")
    metrics = {
        "Precision": results.results_dict.get("metrics/precision(B)", 0.0),
        "Recall": results.results_dict.get("metrics/recall(B)", 0.0),
        "mAP50": results.results_dict.get("metrics/mAP50(B)", 0.0),
        "mAP50-95": results.results_dict.get("metrics/mAP50-95(B)", 0.0)
    }
    
    for metric_name, val in metrics.items():
        print(f"  {metric_name}: {val:.4f}")
        
    metrics_path = os.path.join(backend_dir, "training_metrics.txt")
    with open(metrics_path, "w") as f:
        for metric_name, val in metrics.items():
            f.write(f"{metric_name}: {val:.4f}\n")
    print(f"Saved training metrics to: {metrics_path}")

if __name__ == "__main__":
    main()
