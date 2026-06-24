import os
import json
import yaml
from ultralytics import YOLO

def main():
    backend_dir = os.path.dirname(os.path.abspath(__file__))
    workspace_dir = os.path.dirname(backend_dir)
    datasets_dir = os.path.join(workspace_dir, "datasets")
    
    # Resolve the data configuration file
    data_yaml_path = os.path.join(backend_dir, "data_resolved.yaml")
    if not os.path.exists(data_yaml_path):
        # Fallback to datasets/data.yaml if resolved version doesn't exist
        data_yaml_path = os.path.join(datasets_dir, "data.yaml")
        
    model_path = os.path.join(backend_dir, "models", "best.pt")
    if not os.path.exists(model_path):
        # Fallback if best.pt is not trained yet
        print(f"Warning: Trained weights not found at {model_path}. Falling back to yolov8n.pt for validation.")
        model_path = "yolov8n.pt"

    print(f"Loading model for validation: {model_path}")
    model = YOLO(model_path)

    print("Running validation on validation dataset...")
    metrics = model.val(
        data=data_yaml_path,
        project=os.path.join(backend_dir, "runs"),
        name="predictsafe_val",
        exist_ok=True
    )

    # Retrieve metrics
    precision = metrics.results_dict.get("metrics/precision(B)", 0.0)
    recall = metrics.results_dict.get("metrics/recall(B)", 0.0)
    map50 = metrics.results_dict.get("metrics/mAP50(B)", 0.0)
    map50_95 = metrics.results_dict.get("metrics/mAP50-95(B)", 0.0)
    
    # Calculate F1 Score
    f1_score = 0.0
    if (precision + recall) > 0:
        f1_score = 2 * (precision * recall) / (precision + recall)

    results = {
        "precision": precision,
        "recall": recall,
        "f1_score": f1_score,
        "mAP50": map50,
        "mAP50_95": map50_95,
        "confusion_matrix_saved_at": os.path.abspath(os.path.join(backend_dir, "runs", "predictsafe_val", "confusion_matrix.png"))
    }

    print("\nValidation Results:")
    for k, v in results.items():
        if isinstance(v, float):
            print(f"  {k}: {v:.4f}")
        else:
            print(f"  {k}: {v}")

    # Save to JSON
    json_path = os.path.join(backend_dir, "validation_results.json")
    with open(json_path, "w") as f:
        json.dump(results, f, indent=4)
    print(f"\nSaved validation results to {json_path}")

if __name__ == "__main__":
    main()
