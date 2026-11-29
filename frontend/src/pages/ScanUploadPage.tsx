import React from 'react';
import { ScanLine, Cpu } from 'lucide-react';
import { scanAPI } from '@/lib/api';
import UploadWorkspace from '@/components/upload/UploadWorkspace';

export const ScanUploadPage: React.FC = () => {
  return (
    <UploadWorkspace
      badgeText="Step 02 · As-Built LiDAR Cloud"
      badgeVariant="purple"
      title="Point Cloud Ingestion"
      subtitle="Upload 3D terrestrial laser scans or photogrammetry clouds for voxel cleaning & ICP alignment"
      accept=".ply,.pcd,.las,.laz"
      formats={['.PLY', '.PCD', '.LAS', '.LAZ']}
      dropzoneHint="Drag & drop 3D point cloud or click to browse"
      buttonLabel="Execute Preprocessing Pipeline"
      successTitle="Point Cloud Preprocessed & Saved"
      pipelineSteps={['Upload LiDAR', 'Voxel Downsample', 'ICP Alignment Ready']}
      nextLinkLabel="Open 3D Workspace"
      nextLinkTo={(id) => `/viewer/${id}`}
      DropIcon={ScanLine}
      ActionIcon={Cpu}
      uploadFn={scanAPI.upload}
      listFn={scanAPI.list}
      resultMetrics={[
        { label: 'Filename', value: (r) => r.original_filename || r.filename || 'Scan', mono: true },
        { label: 'Raw Points', value: (r) => (r.original_point_count || 0).toLocaleString() },
        { label: 'Downsampled', value: (r) => (r.processed_point_count || 0).toLocaleString() },
        { label: 'Status', value: (r) => r.processing_status || 'completed', highlightSuccess: true },
      ]}
    />
  );
};

export default ScanUploadPage;
