import * as cdk from 'aws-cdk-lib';
import * as cw from 'aws-cdk-lib/aws-cloudwatch';
import { Construct } from 'constructs';
import { PHP_FPM_METRICS_DEFAULTS } from './php-fpm-metrics';

export interface TmPhpFpmDashboardProps extends cw.DashboardProps {
  /**
   * The value of the `Service` dimension the collector publishes under.
   */
  readonly serviceDimension: string;

  /**
   * The CloudWatch namespace of the metrics.
   *
   * @default 'TM/PhpFpm'
   */
  readonly namespace?: string;
}

/**
 * A dashboard of the php-fpm pool metrics published by the collector
 * container (`TmPhpFpmMetricsOptions`): what is needed to size the pool and
 * to choose a scaling target.
 */
export class TmPhpFpmDashboard extends cw.Dashboard {
  constructor(scope: Construct, id: string, props: TmPhpFpmDashboardProps) {
    super(scope, id, props);

    const metric = (metricName: string, statistic: string, label?: string) => new cw.Metric({
      namespace: props.namespace ?? PHP_FPM_METRICS_DEFAULTS.namespace,
      metricName,
      dimensionsMap: { Service: props.serviceDimension },
      statistic,
      period: cdk.Duration.minutes(1),
      label,
    });

    this.addWidgets(
      new cw.GraphWidget({
        title: 'Pool utilization (active / max_children, %)',
        left: [
          metric('PoolUtilization', 'Average', 'average task'),
          metric('PoolUtilization', 'Maximum', 'busiest task'),
        ],
        leftYAxis: { min: 0, max: 100 },
        width: 12,
        height: 6,
      }),
      new cw.GraphWidget({
        title: 'Workers per task',
        left: [
          metric('ActiveProcesses', 'Average', 'active'),
          metric('IdleProcesses', 'Average', 'idle'),
          metric('TotalProcesses', 'Average', 'total'),
          metric('MaxChildren', 'Maximum', 'max_children'),
        ],
        leftYAxis: { min: 0 },
        width: 12,
        height: 6,
      }),
    );

    this.addWidgets(
      new cw.GraphWidget({
        title: 'Saturation (should stay at 0)',
        left: [
          metric('ListenQueue', 'Maximum', 'listen queue'),
          metric('MaxChildrenReached', 'Sum', 'max_children reached'),
          metric('SlowRequests', 'Sum', 'slow requests'),
        ],
        leftYAxis: { min: 0 },
        width: 12,
        height: 6,
      }),
      new cw.GraphWidget({
        title: 'PHP memory per worker (peak of the last request)',
        left: [
          metric('WorkerMemoryAverage', 'Average', 'average'),
          metric('WorkerMemoryMaximum', 'Maximum', 'maximum'),
        ],
        leftYAxis: { min: 0 },
        width: 12,
        height: 6,
      }),
    );

    this.addWidgets(
      new cw.GraphWidget({
        title: 'Requests accepted by php-fpm (all tasks, per minute)',
        left: [metric('AcceptedConnections', 'Sum', 'requests')],
        leftYAxis: { min: 0 },
        width: 24,
        height: 6,
      }),
    );
  }
}
