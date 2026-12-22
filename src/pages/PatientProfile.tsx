import { useEffect, useState } from "react";

import {
  Avatar,
  Button,
  Card,
  Col,
  DatePicker,
  Form,
  Input,
  Row,
  Select,
  Upload,
  message,
} from "antd";

import {
  UploadOutlined,
  UserOutlined,
} from "@ant-design/icons";

import dayjs from "dayjs";

import { useAuth } from "@/hooks/useAuth";
import UploadImage from "@/components/imageuploader/UploadImage";
import { getAuthToken } from "@/lib/api";

const { TextArea } = Input;

type PatientForm = {
  profile_pic?: any[];
  first_name: string;
  last_name: string;
  email: string;
  dob: any;
  gender: string;
  age_years: string;
  age_months: string;
  contact: string;

  area: string;
  street: string;
  city: string;
  state: string;
  pincode: string;

  id_name: string;
  id_number: string;
  id_photo?: File | null;

  chronic_disease: string;
  past_illness: string;
  surgeries: string;
  allergies: string;
  diagnosis: string;

  vaccine_name: string;
  vaccine_file?: File | null;

  insurance: string;
  provider: string;
  policy_holder_name: string;
  policy_file?: File | null;

  doctor_name: string;
  clinic_name: string;
  location: string;

  disabled: string;
  disability_specify: string;
};

const initialForm: PatientForm = {
  profile_pic: null,

  first_name: "",
  last_name: "",
  email: "",
  dob: null,
  gender: "",
  age_years: "",
  age_months: "",
  contact: "",

  area: "",
  street: "",
  city: "",
  state: "",
  pincode: "",

  id_name: "",
  id_number: "",
  id_photo: null,

  chronic_disease: "",
  past_illness: "",
  surgeries: "",
  allergies: "",
  diagnosis: "",

  vaccine_name: "",
  vaccine_file: null,

  insurance: "",
  provider: "",
  policy_holder_name: "",
  policy_file: null,

  doctor_name: "",
  clinic_name: "",
  location: "",

  disabled: "",
  disability_specify: "",
};

export default function PatientProfile() {
  const { user } = useAuth();
  const [form] = Form.useForm<any>();

  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (user) {
      const fullName =
        user?.user_metadata?.full_name || "";

      const nameParts = fullName.trim().split(" ");

      const firstName = nameParts[0] || "";

      const lastName =
        nameParts.length > 1
          ? nameParts.slice(1).join(" ")
          : "";

      form.setFieldsValue({
        email: user.email || "",
        first_name: firstName,
        last_name: lastName,
      });
    }
  }, [user, form]);

  const handleSave = async (values: PatientForm) => {
    try {
      setLoading(true);

      const formData = new FormData();
      console.log(formData)

      // BASIC VALUES
      Object.entries(values).forEach(([key, value]) => {
        if (
          value !== undefined &&
          value !== null &&
          value !== ""
        ) {
          // DATE FORMAT
          if (key === "dob") {
            formData.append(
              key,
              dayjs(value).format("YYYY-MM-DD")
            );
          }

          // FILE UPLOADS
          else if (
            key === "id_photo" ||
            key === "vaccine_file" ||
            key === "policy_file"
          ) {
            const file =
              value?.fileList?.[0]?.originFileObj;

            if (file) {
              formData.append(key, file);
            }
          }

          // NORMAL VALUES
          else {
            formData.append(key, value as string);
          }
        }
      });

      // PROFILE PIC
      const profilePic =
        values?.profile_pic?.[0]
          ?.originFileObj;

      // TOKEN
      const token = getAuthToken();
      if (!token) throw new Error("Please sign in again before saving your profile.");

      const response = await fetch(
        "/api/patient-profile/",
        {
          method: "POST",

          headers: {
            Authorization: `Token ${token}`,
          },

          body: formData,
        }
      );

      const data = await response.json();

      if (!response.ok) {
        console.log(data);

        throw new Error(
          data?.message ||
          "Failed to update profile"
        );
      }

      console.log("PROFILE UPDATED:", data);

      message.success(
        "Profile updated successfully"
      );
    } catch (error) {
      console.error(error);

      message.error(
        "Failed to update profile"
      );
    } finally {
      setLoading(false);
    }
  };

  return (
    <div
      style={{
        maxWidth: "1200px",
        margin: "0 auto",
        padding: "32px 20px",
      }}
    >

      <Form
        form={form}
        layout="vertical"
        initialValues={initialForm}
        onFinish={handleSave}
      >
        <div
          style={{
            display: "flex",
            justifyContent: "center",
            marginBottom: 32,
          }}
        >
          <Form.Item
            name="profile_pic"
            valuePropName="fileList"
            getValueFromEvent={(e) => e?.fileList}
            style={{ marginBottom: 0 }}
          >
            <UploadImage />
          </Form.Item>
        </div>
        {/* BASIC INFO */}
        <Card
          title="Basic Info"
          style={{ marginBottom: 24 }}
        >
          <Row gutter={16}>
            <Col xs={24} md={12}>
              <Form.Item
                label="First Name"
                name="first_name"
                rules={[
                  {
                    required: true,
                    message:
                      "First name is required",
                  },
                  {
                    pattern: /^[A-Za-z ]+$/,
                    message:
                      "Only alphabets allowed",
                  },
                ]}
              >
                <Input placeholder="Enter first name" />
              </Form.Item>
            </Col>

            <Col xs={24} md={12}>
              <Form.Item
                label="Last Name"
                name="last_name"
                rules={[
                  {
                    required: true,
                    message:
                      "Last name is required",
                  },
                  {
                    pattern: /^[A-Za-z ]+$/,
                    message:
                      "Only alphabets allowed",
                  },
                ]}
              >
                <Input placeholder="Enter last name" />
              </Form.Item>
            </Col>

            <Col xs={24} md={12}>
              <Form.Item
                label="Email"
                name="email"
                rules={[
                  {
                    type: "email",
                    message:
                      "Enter valid email",
                  },
                ]}
              >
                <Input placeholder="Enter email" />
              </Form.Item>
            </Col>

            <Col xs={24} md={12}>
              <Form.Item
                label="Date of Birth"
                name="dob"
                rules={[
                  {
                    required: true,
                    message:
                      "Date of birth is required",
                  },
                ]}
              >
                <DatePicker
                  style={{ width: "100%" }}
                />
              </Form.Item>
            </Col>

            <Col xs={24} md={12}>
              <Form.Item
                label="Gender"
                name="gender"
                rules={[
                  {
                    required: true,
                    message:
                      "Gender is required",
                  },
                ]}
              >
                <Select
                  placeholder="Select gender"
                  options={[
                    {
                      label: "Male",
                      value: "male",
                    },
                    {
                      label: "Female",
                      value: "female",
                    },
                    {
                      label: "Other",
                      value: "other",
                    },
                  ]}
                />
              </Form.Item>
            </Col>

            <Col xs={12} md={12}>
              <Form.Item
                label="Age"
                name="age_years"
                rules={[
                  {
                    required: true,
                    message: "Required",
                  },
                  {
                    pattern: /^[0-9]+$/,
                    message:
                      "Only positive numbers",
                  },
                ]}
              >
                <Input placeholder="Years" />
              </Form.Item>
            </Col>

            <Col xs={24} md={12}>
              <Form.Item
                label="Contact"
                name="contact"
                rules={[
                  {
                    required: true,
                    message:
                      "Contact is required",
                  },
                  {
                    pattern: /^[0-9]{10}$/,
                    message:
                      "Enter valid 10 digit number",
                  },
                ]}
              >
                <Input
                  maxLength={10}
                  placeholder="Enter contact number"
                />
              </Form.Item>
            </Col>
          </Row>
        </Card>

        {/* ADDRESS SECTION */}
        <Card
          title="Address Info"
          style={{ marginBottom: 24 }}
        >
          <Row gutter={16}>
            <Col xs={24} md={12}>
              <Form.Item
                label="Area"
                name="area"
                rules={[
                  {
                    required: true,
                    message: "Area is required",
                  },
                ]}
              >
                <Input placeholder="Enter area" />
              </Form.Item>
            </Col>

            <Col xs={24} md={12}>
              <Form.Item
                label="Street"
                name="street"
                rules={[
                  {
                    required: true,
                    message:
                      "Street is required",
                  },
                ]}
              >
                <Input placeholder="Enter street" />
              </Form.Item>
            </Col>

            <Col xs={24} md={12}>
              <Form.Item
                label="City"
                name="city"
                rules={[
                  {
                    required: true,
                    message: "City is required",
                  },
                ]}
              >
                <Select
                  placeholder="Select city"
                  options={[
                    {
                      label: "Bangalore",
                      value: "bangalore",
                    },
                    {
                      label: "Mumbai",
                      value: "mumbai",
                    },
                    {
                      label: "Delhi",
                      value: "delhi",
                    },
                  ]}
                />
              </Form.Item>
            </Col>

            <Col xs={24} md={12}>
              <Form.Item
                label="State"
                name="state"
                rules={[
                  {
                    required: true,
                    message:
                      "State is required",
                  },
                ]}
              >
                <Select
                  placeholder="Select state"
                  options={[
                    {
                      label: "Karnataka",
                      value: "karnataka",
                    },
                    {
                      label: "Maharashtra",
                      value: "maharashtra",
                    },
                    {
                      label: "Delhi",
                      value: "delhi",
                    },
                  ]}
                />
              </Form.Item>
            </Col>

            <Col xs={24} md={12}>
              <Form.Item
                label="Pincode"
                name="pincode"
                rules={[
                  {
                    required: true,
                    message:
                      "Pincode is required",
                  },
                ]}
              >
                <Input placeholder="Enter pincode" />
              </Form.Item>
            </Col>
          </Row>
        </Card>

        {/* IDENTITY PROOF */}
        <Card
          title="Identity Proof Info"
          style={{ marginBottom: 24 }}
        >
          <Row gutter={16}>
            <Col xs={24} md={12}>
              <Form.Item
                label="ID Name"
                name="id_name"
                rules={[
                  {
                    required: true,
                    message:
                      "ID name is required",
                  },
                ]}
              >
                <Select
                  placeholder="Select ID"
                  options={[
                    {
                      label: "Aadhar Card",
                      value: "aadhar",
                    },
                    {
                      label: "PAN Card",
                      value: "pan",
                    },
                    {
                      label: "Passport",
                      value: "passport",
                    },
                  ]}
                />
              </Form.Item>
            </Col>

            <Col xs={24} md={12}>
              <Form.Item
                label="ID Number"
                name="id_number"
                rules={[
                  {
                    required: true,
                    message:
                      "ID number is required",
                  },
                ]}
              >
                <Input placeholder="Enter ID number" />
              </Form.Item>
            </Col>

            <Col xs={24}>
              <Form.Item
                label="ID Photo"
                name="id_photo"
                valuePropName="fileList"
                getValueFromEvent={(e) => e?.fileList}
                // rules={[
                //   {
                //     required: true,
                //     message:
                //       "ID photo is required",
                //   },
                // ]}
              >
                <UploadImage />

              </Form.Item>
            </Col>
          </Row>
        </Card>

        {/* MEDICAL HISTORY */}
        <Card
          title="Medical History Info"
          style={{ marginBottom: 24 }}
        >
          <Form.Item
            label="Chronic Disease"
            name="chronic_disease"
          >
            <TextArea
              rows={4}
              placeholder="Write in bullet points"
            />
          </Form.Item>

          <Form.Item
            label="Past Illness"
            name="past_illness"
          >
            <TextArea
              rows={4}
              placeholder="Write in bullet points"
            />
          </Form.Item>

          <Form.Item
            label="Surgeries"
            name="surgeries"
          >
            <TextArea
              rows={4}
              placeholder="Write in bullet points"
            />
          </Form.Item>

          <Form.Item
            label="Allergies"
            name="allergies"
          >
            <TextArea
              rows={4}
              placeholder="Write in bullet points"
            />
          </Form.Item>

          <Form.Item
            label="Diagnosis"
            name="diagnosis"
          >
            <TextArea
              rows={4}
              placeholder="Write in bullet points"
            />
          </Form.Item>
        </Card>

        {/* VACCINATION */}
        <Card
          title="Vaccination Info"
          style={{ marginBottom: 24 }}
        >
          <Form.Item
            label="Name"
            name="vaccine_name"
          >
            <Input placeholder="Enter vaccine name" />
          </Form.Item>

          <Form.Item
            label="Vaccine File"
            name="vaccine_file"
          >
            <Upload beforeUpload={() => false}>
              <Button
                icon={<UploadOutlined />}
              >
                Upload Vaccine File
              </Button>
            </Upload>
          </Form.Item>
        </Card>

        {/* INSURANCE */}
        <Card
          title="Insurance Info"
          style={{ marginBottom: 24 }}
        >
          <Row gutter={16}>
            <Col xs={24} md={12}>
              <Form.Item
                label="Insurance"
                name="insurance"
              >
                <Select
                  placeholder="Select option"
                  options={[
                    {
                      label: "Yes",
                      value: "yes",
                    },
                    {
                      label: "No",
                      value: "no",
                    },
                  ]}
                />
              </Form.Item>
            </Col>

            <Col xs={24} md={12}>
              <Form.Item
                label="Provider"
                name="provider"
              >
                <Input placeholder="Provider name" />
              </Form.Item>
            </Col>

            <Col xs={24} md={12}>
              <Form.Item
                label="Policy Holder Name"
                name="policy_holder_name"
              >
                <Input placeholder="Policy holder name" />
              </Form.Item>
            </Col>

            <Col xs={24}>
              <Form.Item
                label="Policy File"
                name="policy_file"
              >
                <Upload beforeUpload={() => false}>
                  <Button
                    icon={<UploadOutlined />}
                  >
                    Upload Policy File
                  </Button>
                </Upload>
              </Form.Item>
            </Col>
          </Row>
        </Card>

        {/* CURRENT CONSULTATION */}
        <Card
          title="Current Consultation Info"
          style={{ marginBottom: 24 }}
        >
          <Row gutter={16}>
            <Col xs={24} md={8}>
              <Form.Item
                label="Dr. Name"
                name="doctor_name"
              >
                <Input placeholder="Doctor name" />
              </Form.Item>
            </Col>

            <Col xs={24} md={8}>
              <Form.Item
                label="Clinic Name"
                name="clinic_name"
              >
                <Input placeholder="Clinic name" />
              </Form.Item>
            </Col>

            <Col xs={24} md={8}>
              <Form.Item
                label="Location"
                name="location"
              >
                <Input placeholder="Location" />
              </Form.Item>
            </Col>
          </Row>
        </Card>

        {/* DISABILITIES */}
        <Card
          title="Disabilities"
          style={{ marginBottom: 24 }}
        >
          <Row gutter={16}>
            <Col xs={24} md={12}>
              <Form.Item
                label="Disabled"
                name="disabled"
              >
                <Select
                  placeholder="Select option"
                  options={[
                    {
                      label: "Yes",
                      value: "yes",
                    },
                    {
                      label: "No",
                      value: "no",
                    },
                  ]}
                />
              </Form.Item>
            </Col>

            <Col xs={24} md={12}>
              <Form.Item
                label="Specify"
                name="disability_specify"
              >
                <Input placeholder="Specify disability" />
              </Form.Item>
            </Col>
          </Row>
        </Card>

        {/* BUTTONS */}
        <div
          style={{
            display: "flex",
            justifyContent: "flex-end",
            gap: 12,
          }}
        >
          <Button size="large">
            Cancel
          </Button>

          <Button
            type="primary"
            htmlType="submit"
            loading={loading}
            size="large"
          >
            Save Changes
          </Button>
        </div>
      </Form>
    </div>
  );
}
