# test_file_uploader.py MinIO Python SDK example
import urllib3

import pytest
from minio import Minio
from minio.error import S3Error


def test_upload():
    upload()

def upload():
    # Create a client with the MinIO server playground, its access key
    # and secret key.
    client = Minio("localhost:9000",
        access_key="NpYsrLCtTyTm6AAT8XYF",
        secret_key="dFJLaq4pw4IYDMxEwtleSiqrtjRBDOykFmVqzIvN",
        secure=False,
        http_client=urllib3.PoolManager(timeout=urllib3.Timeout(connect=2, read=2)),
    )

    # MinIO 是可选的外部服务，连不上时跳过而不是失败
    try:
        found = client.bucket_exists("python-test-bucket")
    except (S3Error, urllib3.exceptions.HTTPError, OSError) as e:
        pytest.skip(f"MinIO 不可用: {e}")

    # The file to upload, change this path if needed
    source_file = "C:\\Users\\53409\\Desktop\\aaa.png"

    # The destination bucket and filename on the MinIO server
    bucket_name = "python-test-bucket"
    destination_file = "aaa-test.png"

    # Make the bucket if it doesn't exist.
    if not found:
        client.make_bucket(bucket_name)
        print("Created bucket", bucket_name)
    else:
        print("Bucket", bucket_name, "already exists")

    # Upload the file, renaming it in the process
    client.fput_object(
        bucket_name, destination_file, source_file,
    )
    print(
        source_file, "successfully uploaded as object",
        destination_file, "to bucket", bucket_name,
    )

