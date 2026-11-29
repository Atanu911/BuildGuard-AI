import React from 'react';
import { Upload, FileBox } from 'lucide-react';
import { bimAPI } from '@/lib/api';
import UploadWorkspace from '@/components/upload/UploadWorkspace';

export const BIMUploadPage: React.FC = () => {
  return (
    <UploadWorkspace
      badgeText="Step 01 · Planned Geometry"
      badgeVariant="cyan"
      title="BIM Model Ingestion"
      subtitle="Upload Industry Foundation Classes (IFC) blueprints or 3D geometry (OBJ / STL)"
      accept=".ifc,.obj,.stl"
      formats={['.IFC', '.OBJ', '.STL']}
      dropzoneHint="Drag & drop BIM blueprint or click to browse"
      buttonLabel="Parse Structural Entities"
      successTitle="BIM Model Successfully Ingested"
      pipelineSteps={['Upload CAD/IFC', 'Extract Entities', 'Reference Ready']}
      nextLinkLabel="Go to Project Details"
      nextLinkTo={(id) => `/projects/${id}`}
      DropIcon={FileBox}
      ActionIcon={Upload}
      uploadFn={bimAPI.upload}
      listFn={bimAPI.list}
      resultMetrics={[
        { label: 'Filename', value: (r) => r.original_filename || r.filename || 'Model', mono: true },
        { label: 'Format', value: (r) => r.file_format || 'IFC' },
        { label: 'Elements', value: (r) => (r.num_elements || 0).toLocaleString() },
        { label: 'Status', value: (r) => r.processing_status || 'completed', highlightSuccess: true },
      ]}
    />
  );
};

export default BIMUploadPage;
