---
title: Onboard Visual State Estimation for a Tumbling Non-Cooperative Target on the ATMOS Free-Flying Platform
subtitle: thesis project
category: thesis
slug: 7_project
img: /assets/img/prasetyo_thesis.png
order: 0
student: Prasetyo Wibowo Laksono Sanjaya
cosupervisor: Elias Krantz
company: KTH Royal Institute of Technology
---

Active debris removal and on-orbit servicing missions require a chaser spacecraft to characterise the motion of a non-cooperative target that may be tumbling freely. Existing hardware-validated demonstrations of this capability rely on platforms and infrastructure available to a small number of institutions, limiting reproducibility.

This thesis designs, implements, and evaluates an onboard visual state estimation pipeline for a passively tumbling non-cooperative target on the ATMOS open-source free-flying platform, operating without any external pose reference and using a stereo depth camera as the only measurement source.

Two front-ends are compared as sources of relative pose odometry, a dense variant registering depth point clouds with KISS-Matcher and a sparse variant registering tracked image features with TEASER++. These measurements are fused with a torque-free rigid body dynamics model by two alternative back-ends, an Extended Kalman Filter and a GTSAM fixed-lag smoother, evaluated on an identical measurement stream. The estimated state drives a model predictive controller through a synchronisation manoeuvre.

The pipeline is implemented in ROS 2 and evaluated in both software-in-the-loop and hardware experiments in the KTH Space Robotics Laboratory, using a one-factor-at-a-time sensitivity analysis across target angular velocity, viewing geometry, standoff distance, frame rate, and depth noise.

The main finding is that the relative accuracy of the two front-ends inverts between simulation and hardware, dense being more accurate in simulation but the sparse front-end proving more reliable on the low-texture hardware target, where the stereo cloud fragments. This inversion arises because dense registration depends on a complete and stable point cloud, a condition the simulator satisfies but the hardware target does not. The two back-ends agree when the front-end error is a systematic bias but diverge when it is random noise, where the fixed-lag smoother yields the lower-jitter estimate necessary for the control loop.

The camera-only estimate proved sufficient to drive the synchronisation manoeuvre, establishing feasibility within an envelope bounded by minimum range, surface texture, inter-frame rotation, and viewing geometry. This provides a reproducible baseline for further research on non-cooperative target estimation.

The video below summarises the pipeline and shows the estimation and synchronisation experiments in simulation and on the hardware platform.

@[video](/assets/video/prasetyo_thesis.mp4 /assets/img/prasetyo_thesis_poster.jpg)
