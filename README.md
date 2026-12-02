# COVIDxCT-3A · CT Studio

Dự án huấn luyện và so sánh **bảy mô hình phân loại lát cắt CT ngực** theo ba nhãn **Bình thường**, **Viêm phổi** và **COVID-19**. CT Studio là ứng dụng web minh họa kết quả của mô hình được chọn trên tập validation.

## Dữ liệu và cách chia tập

Thực nghiệm sử dụng COVIDx CT-3A. Bảy mô hình dùng chung tập train 100.000 lát cắt, lấy theo hạn mức từng lớp và vẫn giữ đủ 4.249 bệnh nhân của tập train. Validation và test được giữ nguyên. Mã bệnh nhân không giao nhau giữa ba tập. [Nguồn COVIDx CT-3A trên Kaggle](https://www.kaggle.com/datasets/hgunraj/covidxct)

| Tập | Số lát cắt | Số bệnh nhân | Bình thường | Viêm phổi | COVID-19 |
| --- | ---: | ---: | ---: | ---: | ---: |
| Train | 100.000 | 4.249 | 30.000 | 25.000 | 45.000 |
| Validation | 33.725 | 560 | 17.570 | 8.008 | 8.147 |
| Test | 33.781 | 503 | 17.922 | 7.965 | 7.894 |

## Phương pháp huấn luyện

1. **Tiền xử lý ảnh.** Chuyển ảnh sang RGB, đổi kích thước cạnh ngắn thành 256 pixel, cắt giữa 224 × 224 pixel và chuẩn hóa theo ImageNet.
2. **Trích đặc trưng.** Dùng EfficientNet-B0 với trọng số ImageNet để trích một vector 1.280 đặc trưng mỗi lát cắt. Bảy bộ phân loại dùng chung các vector này.
3. **Huấn luyện và lưu checkpoint.** Notebook dùng seed 42 và lưu tiến độ từng bước vào Google Drive. Một bước tương ứng với một epoch của MLP, một lần thêm cây hoặc vòng boosting, hoặc một lần huấn luyện với bộ tham số kế tiếp tùy mô hình.
4. **Chọn và đánh giá.** Chọn checkpoint tốt nhất của từng mô hình theo macro-F1 trên validation. Xếp hạng các mô hình theo chỉ số này để chọn bản demo, rồi đánh giá cả bảy trên cùng tập test. Macro-F1 lấy trung bình F1 của ba lớp với trọng số bằng nhau.

## Kết quả thực nghiệm

| Mô hình | Tên trong notebook | Macro-F1 validation | Macro-F1 test | Accuracy test |
| --- | --- | ---: | ---: | ---: |
| **Histogram Gradient Boosting** | `hist_gradient_boosting` | **83,07%** | 83,97% | 84,69% |
| Logistic Regression | `logistic_regression` | 82,86% | **84,44%** | **85,44%** |
| SVM tuyến tính | `svm_linear` | 82,33% | 83,86% | 84,78% |
| ANN (MLP) | `ann_mlp` | 81,33% | 83,58% | 83,43% |
| Random Forest | `random_forest` | 80,44% | 81,24% | 82,45% |
| Gaussian Naive Bayes | `gaussian_nb` | 70,60% | 71,54% | 74,66% |
| Decision Tree | `decision_tree` | 68,92% | 69,74% | 71,84% |

**Histogram Gradient Boosting** được chọn cho web vì có macro-F1 validation cao nhất. **Logistic Regression** đạt macro-F1 test cao nhất. Với mô hình demo, lớp COVID-19 có precision **64,29%** và recall **87,09%** trên test. Các chỉ số được tính trên từng lát cắt. [Bảng validation](COVIDx_CT3A/runs/v1/comparison/full/validation_comparison.csv) · [Bảng test](COVIDx_CT3A/runs/v1/comparison/full/test_comparison.csv) · [Chỉ số từng lớp và ma trận nhầm lẫn](COVIDx_CT3A/runs/v1/comparison/full/test_metrics.json)

## Huấn luyện lại trên Colab

1. Mở [notebook huấn luyện](Train_COVIDx_CT3A_Colab.ipynb) trong Google Colab. Thêm `KAGGLE_API_TOKEN` vào Colab Secrets, hoặc dùng cặp `KAGGLE_USERNAME` và `KAGGLE_KEY`. Nếu đã có ZIP đầy đủ, đặt đường dẫn ở `LOCAL_KAGGLE_ZIP`.
2. Đặt `ACTION = "train"`, chọn một tên ở cột **Tên trong notebook** cho `MODEL`, bật `QUICK_TEST = True` và chọn **Run all** để kiểm tra với tối đa 5 bước.
3. Đặt `QUICK_TEST = False` và chạy lần lượt cả bảy mô hình, tối đa 30 bước mỗi mô hình. Quá trình dừng sớm sau 6 bước liên tiếp không cải thiện trên validation. Nếu Colab ngắt, giữ nguyên cấu hình và chạy lại để tiếp tục từ checkpoint trên Drive.
4. Khi đã đủ bảy mô hình ở chế độ full, giữ `QUICK_TEST = False`, đổi `ACTION = "select"` và chạy lại. Kết quả so sánh và gói web được ghi tại `MyDrive/COVIDx_CT3A/runs/v1/comparison/full/` với cấu hình mặc định.

## Chạy và sử dụng web

1. Tải repo bằng **Code → Download ZIP**, giải nén và cài Python 3.12 hoặc 3.13. Mở PowerShell tại thư mục dự án và làm theo [hướng dẫn cài thư viện và khởi động](web/README.md#chạy-trên-windows). Gói mô hình đi kèm chạy trên CPU, không cần huấn luyện lại hay đăng nhập Kaggle.
2. Mở [CT Studio](http://127.0.0.1:8000). Chọn một hoặc nhiều ảnh PNG/JPEG tối đa 10 MB mỗi ảnh, hoặc bấm **Thêm ảnh mẫu**. Bấm **Phân tích ảnh** để xem kết quả.
3. Chọn từng ảnh trong danh sách để xem điểm theo lớp và bản đồ vùng ảnh nếu có. Dùng **Tải CSV** để lưu kết quả hoặc mở **Đánh giá mô hình** để xem bảng so sánh.

## Cấu trúc repo

- [`Train_COVIDx_CT3A_Colab.ipynb`](Train_COVIDx_CT3A_Colab.ipynb) chuẩn bị dữ liệu, trích đặc trưng, huấn luyện và đánh giá.
- [`web/`](web/) chứa máy chủ FastAPI, mã suy luận và giao diện.
- [`COVIDx_CT3A/`](COVIDx_CT3A/) chứa gói mô hình, số liệu đánh giá và 12 ảnh mẫu dùng cho demo. Ảnh mẫu và nhãn đi kèm được phân phối theo [CC BY-NC-SA 4.0](https://creativecommons.org/licenses/by-nc-sa/4.0/). [Nguồn dữ liệu và ghi công của COVID-Net](https://github.com/haydengunraj/COVIDNet-CT/blob/master/docs/dataset.md#licenses-and-acknowledgements-for-the-datasets-used)
