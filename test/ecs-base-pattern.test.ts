import * as path from 'path';
import * as cdk from 'aws-cdk-lib';
import { Duration } from 'aws-cdk-lib';
import { Match, Template } from 'aws-cdk-lib/assertions';
import * as ec2 from 'aws-cdk-lib/aws-ec2';
import * as elbv2 from 'aws-cdk-lib/aws-elasticloadbalancingv2';
import { TmApplicationLoadBalancedFargateService } from '../src';

const buildContextPath = path.join(__dirname, 'fixtures', 'ecs-app');

test('target group uses least outstanding requests by default', () => {
  const app = new cdk.App();
  const stack = new cdk.Stack(app, 'TestStack');
  const vpc = new ec2.Vpc(stack, 'Vpc', { maxAzs: 2 });

  new TmApplicationLoadBalancedFargateService(stack, 'Service', {
    vpc,
    buildContextPath,
    buildDockerfile: 'Dockerfile',
    protocol: elbv2.ApplicationProtocol.HTTP,
    minTaskCount: 1,
    maxTaskCount: 2,
  });

  const template = Template.fromStack(stack);
  template.hasResourceProperties('AWS::ElasticLoadBalancingV2::TargetGroup', {
    TargetGroupAttributes: Match.arrayWith([
      { Key: 'load_balancing.algorithm.type', Value: 'least_outstanding_requests' },
    ]),
  });
});

test('target group deregistration delay defaults to 60 seconds', () => {
  const app = new cdk.App();
  const stack = new cdk.Stack(app, 'TestStack');
  const vpc = new ec2.Vpc(stack, 'Vpc', { maxAzs: 2 });

  new TmApplicationLoadBalancedFargateService(stack, 'Service', {
    vpc,
    buildContextPath,
    buildDockerfile: 'Dockerfile',
    protocol: elbv2.ApplicationProtocol.HTTP,
    minTaskCount: 1,
    maxTaskCount: 2,
  });

  const template = Template.fromStack(stack);
  template.hasResourceProperties('AWS::ElasticLoadBalancingV2::TargetGroup', {
    TargetGroupAttributes: Match.arrayWith([
      { Key: 'deregistration_delay.timeout_seconds', Value: '60' },
    ]),
  });
});

test('service enables high-resolution 20s CPUUtilization monitoring by default', () => {
  const app = new cdk.App();
  const stack = new cdk.Stack(app, 'TestStack');
  const vpc = new ec2.Vpc(stack, 'Vpc', { maxAzs: 2 });

  new TmApplicationLoadBalancedFargateService(stack, 'Service', {
    vpc,
    buildContextPath,
    buildDockerfile: 'Dockerfile',
    protocol: elbv2.ApplicationProtocol.HTTP,
    minTaskCount: 1,
    maxTaskCount: 2,
  });

  const template = Template.fromStack(stack);
  template.hasResourceProperties('AWS::ECS::Service', {
    Monitoring: {
      MetricConfigurations: [
        { MetricNames: ['CPUUtilization'], ResolutionSeconds: 20 },
      ],
    },
  });
});

test('service monitoring configuration is overridable', () => {
  const app = new cdk.App();
  const stack = new cdk.Stack(app, 'TestStack');
  const vpc = new ec2.Vpc(stack, 'Vpc', { maxAzs: 2 });

  new TmApplicationLoadBalancedFargateService(stack, 'Service', {
    vpc,
    buildContextPath,
    buildDockerfile: 'Dockerfile',
    protocol: elbv2.ApplicationProtocol.HTTP,
    minTaskCount: 1,
    maxTaskCount: 2,
    monitoringConfiguration: {
      metricConfigurations: [
        { metricNames: ['CPUUtilization', 'MemoryUtilization'], resolutionSeconds: 20 },
      ],
    },
  });

  const template = Template.fromStack(stack);
  template.hasResourceProperties('AWS::ECS::Service', {
    Monitoring: {
      MetricConfigurations: [
        { MetricNames: ['CPUUtilization', 'MemoryUtilization'], ResolutionSeconds: 20 },
      ],
    },
  });
});

test('target group load balancing algorithm is overridable', () => {
  const app = new cdk.App();
  const stack = new cdk.Stack(app, 'TestStack');
  const vpc = new ec2.Vpc(stack, 'Vpc', { maxAzs: 2 });

  new TmApplicationLoadBalancedFargateService(stack, 'Service', {
    vpc,
    buildContextPath,
    buildDockerfile: 'Dockerfile',
    protocol: elbv2.ApplicationProtocol.HTTP,
    minTaskCount: 1,
    maxTaskCount: 2,
    loadBalancingAlgorithmType: elbv2.TargetGroupLoadBalancingAlgorithmType.ROUND_ROBIN,
  });

  const template = Template.fromStack(stack);
  template.hasResourceProperties('AWS::ElasticLoadBalancingV2::TargetGroup', {
    TargetGroupAttributes: Match.arrayWith([
      { Key: 'load_balancing.algorithm.type', Value: 'round_robin' },
    ]),
  });
});

test('target group health check is left at the default when not provided', () => {
  const app = new cdk.App();
  const stack = new cdk.Stack(app, 'TestStack');
  const vpc = new ec2.Vpc(stack, 'Vpc', { maxAzs: 2 });

  new TmApplicationLoadBalancedFargateService(stack, 'Service', {
    vpc,
    buildContextPath,
    buildDockerfile: 'Dockerfile',
    protocol: elbv2.ApplicationProtocol.HTTP,
    minTaskCount: 1,
    maxTaskCount: 2,
  });

  const template = Template.fromStack(stack);
  // Backwards compatibility: we must not emit any health check overrides
  // (path / thresholds / intervals / matcher) when healthCheck is not passed.
  template.hasResourceProperties('AWS::ElasticLoadBalancingV2::TargetGroup', {
    HealthCheckPath: Match.absent(),
    HealthCheckIntervalSeconds: Match.absent(),
    HealthCheckTimeoutSeconds: Match.absent(),
    HealthyThresholdCount: Match.absent(),
    UnhealthyThresholdCount: Match.absent(),
    Matcher: Match.absent(),
  });
});

test('target group health check is applied when provided', () => {
  const app = new cdk.App();
  const stack = new cdk.Stack(app, 'TestStack');
  const vpc = new ec2.Vpc(stack, 'Vpc', { maxAzs: 2 });

  new TmApplicationLoadBalancedFargateService(stack, 'Service', {
    vpc,
    buildContextPath,
    buildDockerfile: 'Dockerfile',
    protocol: elbv2.ApplicationProtocol.HTTP,
    minTaskCount: 1,
    maxTaskCount: 2,
    targetGroupHealthCheck: {
      protocol: elbv2.Protocol.HTTP,
      path: '/typo3/',
      port: 'traffic-port',
      unhealthyThresholdCount: 6,
      timeout: Duration.seconds(10),
      interval: Duration.seconds(60),
      healthyThresholdCount: 2,
      healthyHttpCodes: '200',
    },
  });

  const template = Template.fromStack(stack);
  template.hasResourceProperties('AWS::ElasticLoadBalancingV2::TargetGroup', {
    HealthCheckProtocol: 'HTTP',
    HealthCheckPath: '/typo3/',
    HealthCheckPort: 'traffic-port',
    UnhealthyThresholdCount: 6,
    HealthCheckTimeoutSeconds: 10,
    HealthCheckIntervalSeconds: 60,
    HealthyThresholdCount: 2,
    Matcher: { HttpCode: '200' },
  });
});

test('default CPU and memory target-tracking scaling policies are applied by default', () => {
  const app = new cdk.App();
  const stack = new cdk.Stack(app, 'TestStack');
  const vpc = new ec2.Vpc(stack, 'Vpc', { maxAzs: 2 });

  new TmApplicationLoadBalancedFargateService(stack, 'Service', {
    vpc,
    buildContextPath,
    buildDockerfile: 'Dockerfile',
    protocol: elbv2.ApplicationProtocol.HTTP,
    minTaskCount: 1,
    maxTaskCount: 2,
  });

  const template = Template.fromStack(stack);
  // Two target-tracking policies (CPU + memory), both at 30% by default.
  template.resourceCountIs('AWS::ApplicationAutoScaling::ScalingPolicy', 2);
  template.hasResourceProperties('AWS::ApplicationAutoScaling::ScalingPolicy', {
    PolicyType: 'TargetTrackingScaling',
    TargetTrackingScalingPolicyConfiguration: {
      TargetValue: 30,
      PredefinedMetricSpecification: { PredefinedMetricType: 'ECSServiceAverageCPUUtilization' },
    },
  });
  template.hasResourceProperties('AWS::ApplicationAutoScaling::ScalingPolicy', {
    PolicyType: 'TargetTrackingScaling',
    TargetTrackingScalingPolicyConfiguration: {
      TargetValue: 30,
      PredefinedMetricSpecification: { PredefinedMetricType: 'ECSServiceAverageMemoryUtilization' },
    },
  });
});

test('disableMemoryScaling keeps only the CPU policy', () => {
  const app = new cdk.App();
  const stack = new cdk.Stack(app, 'TestStack');
  const vpc = new ec2.Vpc(stack, 'Vpc', { maxAzs: 2 });

  new TmApplicationLoadBalancedFargateService(stack, 'Service', {
    vpc,
    buildContextPath,
    buildDockerfile: 'Dockerfile',
    protocol: elbv2.ApplicationProtocol.HTTP,
    minTaskCount: 1,
    maxTaskCount: 2,
    disableMemoryScaling: true,
  });

  const template = Template.fromStack(stack);
  template.resourceCountIs('AWS::ApplicationAutoScaling::ScalingPolicy', 1);
  template.hasResourceProperties('AWS::ApplicationAutoScaling::ScalingPolicy', {
    TargetTrackingScalingPolicyConfiguration: {
      PredefinedMetricSpecification: { PredefinedMetricType: 'ECSServiceAverageCPUUtilization' },
    },
  });
  expect(JSON.stringify(template.toJSON())).not.toContain('ECSServiceAverageMemoryUtilization');
});

test('tasks and the deployment hook are public by default', () => {
  const app = new cdk.App();
  const stack = new cdk.Stack(app, 'TestStack');
  const vpc = new ec2.Vpc(stack, 'Vpc', { maxAzs: 2 });

  new TmApplicationLoadBalancedFargateService(stack, 'Service', {
    vpc,
    buildContextPath,
    buildDockerfile: 'Dockerfile',
    protocol: elbv2.ApplicationProtocol.HTTP,
    ecsDeploymentHookProps: { containerName: 'web', command: ['/usr/local/bin/deployment-hook.sh'] },
  });

  const template = Template.fromStack(stack);
  const publicSubnets = vpc.publicSubnets.map(subnet => ({ Ref: stack.getLogicalId(subnet.node.defaultChild as cdk.CfnElement) }));
  template.hasResourceProperties('AWS::ECS::Service', {
    NetworkConfiguration: { AwsvpcConfiguration: Match.objectLike({ AssignPublicIp: 'ENABLED', Subnets: publicSubnets }) },
  });
  const hook = Object.values(template.findResources('AWS::Lambda::Function')).find(r =>
    JSON.stringify(r).includes('ECS deployment hook triggered'));
  expect(JSON.stringify(hook)).toContain("assignPublicIp: 'ENABLED'");
  expect(JSON.stringify(hook)).toContain(JSON.stringify(publicSubnets[0]));
});

test('with private task subnets, the tasks, the scheduled task and the deployment hook have no public IP', () => {
  const app = new cdk.App();
  const stack = new cdk.Stack(app, 'TestStack');
  const vpc = new ec2.Vpc(stack, 'Vpc', { maxAzs: 2 });

  new TmApplicationLoadBalancedFargateService(stack, 'Service', {
    vpc,
    buildContextPath,
    buildDockerfile: 'Dockerfile',
    protocol: elbv2.ApplicationProtocol.HTTP,
    taskSubnets: { subnetType: ec2.SubnetType.PRIVATE_WITH_EGRESS },
    assignPublicIp: false,
    scheduledTasksCommand: '/usr/local/bin/run-scheduler.sh',
    ecsDeploymentHookProps: { containerName: 'web', command: ['/usr/local/bin/deployment-hook.sh'] },
  });

  const template = Template.fromStack(stack);
  const privateSubnets = vpc.privateSubnets.map(subnet => ({ Ref: stack.getLogicalId(subnet.node.defaultChild as cdk.CfnElement) }));
  template.hasResourceProperties('AWS::ECS::Service', {
    NetworkConfiguration: {
      AwsvpcConfiguration: Match.objectLike({ AssignPublicIp: 'DISABLED', Subnets: privateSubnets }),
    },
  });
  template.hasResourceProperties('AWS::Events::Rule', {
    Targets: [Match.objectLike({
      EcsParameters: Match.objectLike({
        NetworkConfiguration: { AwsVpcConfiguration: Match.objectLike({ AssignPublicIp: 'DISABLED', Subnets: privateSubnets }) },
      }),
    })],
  });
  const hook = Object.values(template.findResources('AWS::Lambda::Function')).find(r =>
    JSON.stringify(r).includes('ECS deployment hook triggered'));
  expect(JSON.stringify(hook)).toContain("assignPublicIp: 'DISABLED'");
  expect(JSON.stringify(hook)).toContain(JSON.stringify(privateSubnets[0]));
});

test('disableDefaultScaling removes the built-in policies but keeps the scalable target', () => {
  const app = new cdk.App();
  const stack = new cdk.Stack(app, 'TestStack');
  const vpc = new ec2.Vpc(stack, 'Vpc', { maxAzs: 2 });

  const service = new TmApplicationLoadBalancedFargateService(stack, 'Service', {
    vpc,
    buildContextPath,
    buildDockerfile: 'Dockerfile',
    protocol: elbv2.ApplicationProtocol.HTTP,
    minTaskCount: 1,
    maxTaskCount: 5,
    disableDefaultScaling: true,
  });

  // The scalable task count is still exposed for a full custom override.
  expect(service.scalableTaskCount).toBeDefined();
  service.scalableTaskCount.scaleOnRequestCount('RequestScaling', {
    requestsPerTarget: 1000,
    targetGroup: service.targetGroup,
  });

  const template = Template.fromStack(stack);
  // Only the single custom policy exists; the two defaults are gone.
  template.resourceCountIs('AWS::ApplicationAutoScaling::ScalingPolicy', 1);
  template.hasResourceProperties('AWS::ApplicationAutoScaling::ScalableTarget', {
    MinCapacity: 1,
    MaxCapacity: 5,
  });
  template.hasResourceProperties('AWS::ApplicationAutoScaling::ScalingPolicy', {
    TargetTrackingScalingPolicyConfiguration: {
      PredefinedMetricSpecification: { PredefinedMetricType: 'ALBRequestCountPerTarget' },
    },
  });
});

test('phpFpmContainer adds a php-fpm container sharing the volumes', () => {
  const app = new cdk.App();
  const stack = new cdk.Stack(app, 'TestStack');
  const vpc = new ec2.Vpc(stack, 'Vpc', { maxAzs: 2 });

  const service = new TmApplicationLoadBalancedFargateService(stack, 'Service', {
    vpc,
    buildContextPath,
    buildDockerfile: 'Dockerfile',
    protocol: elbv2.ApplicationProtocol.HTTP,
    phpFpmContainer: { buildContextPath, buildDockerfile: 'Dockerfile', memoryLimitMiB: 1024 },
    efsVolumes: [{ name: 'assets', path: '/var/www/public/typo3temp/assets' }],
    sharedVolumes: [{ name: 'shared', path: '/mnt/shared' }],
    scheduledTasksCommand: '/usr/local/bin/run-scheduler.sh',
    scheduledTaskContainerName: 'php-fpm',
  });

  expect(service.phpFpmContainer?.containerName).toBe('php-fpm');
  expect(service.efsFileSystems).toHaveLength(1);
  const mountPoints = [
    { ContainerPath: '/var/www/public/typo3temp/assets', SourceVolume: 'assets', ReadOnly: false },
    { ContainerPath: '/mnt/shared', SourceVolume: 'shared', ReadOnly: false },
  ];
  const template = Template.fromStack(stack);
  template.hasResourceProperties('AWS::ECS::TaskDefinition', {
    Volumes: Match.arrayWith([{ Name: 'shared' }]),
    ContainerDefinitions: [
      Match.objectLike({ Name: 'web', MountPoints: mountPoints, DependsOn: [{ ContainerName: 'php-fpm', Condition: 'START' }] }),
      Match.objectLike({ Name: 'php-fpm', Memory: 1024, MountPoints: mountPoints, PortMappings: [Match.objectLike({ ContainerPort: 9000 })] }),
    ],
  });
  template.hasResourceProperties('AWS::Events::Rule', {
    Targets: [Match.objectLike({
      Input: Match.serializedJson(Match.objectLike({ containerOverrides: [Match.objectLike({ name: 'php-fpm' })] })),
    })],
  });
});

test('phpFpmContainer.metrics adds a non-essential collector that publishes the pool status', () => {
  const app = new cdk.App();
  const stack = new cdk.Stack(app, 'TestStack');
  const vpc = new ec2.Vpc(stack, 'Vpc', { maxAzs: 2 });

  const service = new TmApplicationLoadBalancedFargateService(stack, 'Service', {
    vpc,
    buildContextPath,
    buildDockerfile: 'Dockerfile',
    protocol: elbv2.ApplicationProtocol.HTTP,
    phpFpmContainer: { buildContextPath, buildDockerfile: 'Dockerfile', metrics: { maxChildren: 20 } },
    efsVolumes: [{ name: 'assets', path: '/var/www/public/typo3temp/assets' }],
  });

  expect(service.phpFpmMetricsContainer?.containerName).toBe('php-fpm-metrics');
  const template = Template.fromStack(stack);
  template.hasResourceProperties('AWS::ECS::TaskDefinition', {
    ContainerDefinitions: [
      Match.objectLike({ Name: 'web' }),
      Match.objectLike({ Name: 'php-fpm' }),
      Match.objectLike({
        Name: 'php-fpm-metrics',
        Essential: false,
        Cpu: 32,
        Memory: 64,
        StopTimeout: 5,
        LinuxParameters: { InitProcessEnabled: true },
        EntryPoint: ['php', '-r'],
        Command: [Match.stringLikeRegexp('cgi-fcgi -bind -connect')],
        DependsOn: [{ ContainerName: 'php-fpm', Condition: 'START' }],
        Environment: [
          { Name: 'TM_FPM_METRICS_NAMESPACE', Value: 'TM/PhpFpm' },
          { Name: 'TM_FPM_METRICS_SERVICE', Value: 'TestStack' },
          { Name: 'TM_FPM_METRICS_STATUS_PATH', Value: '/fpm-status' },
          { Name: 'TM_FPM_METRICS_INTERVAL', Value: '20' },
          { Name: 'TM_FPM_METRICS_TARGET', Value: '127.0.0.1:9000' },
          { Name: 'TM_FPM_METRICS_MAX_CHILDREN', Value: '20' },
        ],
        // Neither the application's volumes nor its secrets.
        MountPoints: Match.absent(),
        Secrets: Match.absent(),
      }),
    ],
  });
  template.hasResourceProperties('AWS::Logs::LogGroup', { RetentionInDays: 7 });
});

test('without phpFpmContainer the task keeps a single web container', () => {
  const app = new cdk.App();
  const stack = new cdk.Stack(app, 'TestStack');
  const vpc = new ec2.Vpc(stack, 'Vpc', { maxAzs: 2 });

  const service = new TmApplicationLoadBalancedFargateService(stack, 'Service', {
    vpc,
    buildContextPath,
    buildDockerfile: 'Dockerfile',
    protocol: elbv2.ApplicationProtocol.HTTP,
  });

  expect(service.phpFpmContainer).toBeUndefined();
  Template.fromStack(stack).hasResourceProperties('AWS::ECS::TaskDefinition', {
    ContainerDefinitions: [Match.objectLike({ Name: 'web', EntryPoint: Match.absent(), Command: Match.absent() })],
  });
});
