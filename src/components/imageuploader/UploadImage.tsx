import React, { useState } from "react";

import { PlusOutlined } from "@ant-design/icons";

import { Image, Upload } from "antd";

import type {
  GetProp,
  UploadFile,
  UploadProps,
} from "antd";

type FileType = Parameters<
  GetProp<UploadProps, "beforeUpload">
>[0];

const getBase64 = (
  file: FileType
): Promise<string> =>
  new Promise((resolve, reject) => {
    const reader = new FileReader();

    reader.readAsDataURL(file);

    reader.onload = () =>
      resolve(reader.result as string);

    reader.onerror = (error) =>
      reject(error);
  });

const UploadImage: React.FC = () => {
  const [previewOpen, setPreviewOpen] =
    useState(false);

  const [previewImage, setPreviewImage] =
    useState("");

  const [fileList, setFileList] = useState<
    UploadFile[]
  >([]);

  // PREVIEW IMAGE
  const handlePreview = async (
    file: UploadFile
  ) => {
    if (
      !file.url &&
      !file.preview &&
      file.originFileObj
    ) {
      file.preview = await getBase64(
        file.originFileObj as FileType
      );
    }

    setPreviewImage(
      file.url || (file.preview as string)
    );

    setPreviewOpen(true);
  };

  // HANDLE FILE CHANGE
  const handleChange: UploadProps["onChange"] =
    async ({ fileList: newFileList }) => {
      const latestFile =
        newFileList.slice(-1)[0];

      if (
        latestFile &&
        latestFile.originFileObj
      ) {
        latestFile.preview =
          await getBase64(
            latestFile.originFileObj as FileType
          );
      }

      setFileList(
        latestFile ? [latestFile] : []
      );
    };

  // REMOVE IMAGE
  const handleRemove = () => {
    setFileList([]);
    setPreviewImage("");
  };

  const uploadButton = (
    <button
      type="button"
      style={{
        border: 0,
        background: "none",
        cursor: "pointer",
      }}
    >
      <PlusOutlined />

      <div style={{ marginTop: 8 }}>
        Upload
      </div>
    </button>
  );

  return (
    <>
      <Upload
        beforeUpload={() => false}
        listType="picture-circle"
        fileList={fileList}
        onPreview={handlePreview}
        onChange={handleChange}
        onRemove={handleRemove}
        maxCount={1}
      >
        {fileList.length >= 1
          ? null
          : uploadButton}
      </Upload>

      <Image
        styles={{
          root: { display: "none" },
        }}
        preview={{
          open: previewOpen,
          onOpenChange: (visible) =>
            setPreviewOpen(visible),
          afterOpenChange: (visible) => {
            if (!visible) {
              setPreviewImage("");
            }
          },
        }}
        src={previewImage}
      />
    </>
  );
};

export default UploadImage;