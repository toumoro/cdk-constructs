/**
 * Publishes the php-fpm pool status as CloudWatch metrics, from a small
 * collector container added to the task.
 */
export interface TmPhpFpmMetricsOptions {
  /**
   * The CloudWatch namespace of the metrics.
   *
   * @default 'TM/PhpFpm'
   */
  readonly namespace?: string;

  /**
   * The value of the `Service` dimension. Every task of the service publishes
   * under the same value: `Average` is the average task, `Maximum` the busiest.
   *
   * @default - the stack name
   */
  readonly serviceDimension?: string;

  /**
   * The `pm.status_path` of the pool.
   *
   * @default '/fpm-status'
   */
  readonly statusPath?: string;

  /**
   * Seconds between two reads of the status page.
   *
   * @default 20
   */
  readonly intervalSeconds?: number;

  /**
   * The `pm.max_children` of the pool. The status page doesn't report it, so
   * `PoolUtilization` and `MaxChildren` are only published when it is given.
   *
   * @default - no PoolUtilization metric
   */
  readonly maxChildren?: number;

  /**
   * CPU units reserved for the collector container.
   *
   * @default 32
   */
  readonly cpu?: number;

  /**
   * Hard memory limit of the collector container, in MiB.
   *
   * @default 64
   */
  readonly memoryLimitMiB?: number;
}

/**
 * Defaults shared by the collector container and the dashboard.
 */
export const PHP_FPM_METRICS_DEFAULTS = {
  namespace: 'TM/PhpFpm',
  statusPath: '/fpm-status',
  intervalSeconds: 20,
  cpu: 32,
  memoryLimitMiB: 64,
};

/**
 * The collector, run with `php -r` in the php-fpm image (it needs `php` and
 * `cgi-fcgi`, both in tm-php-fpm). It reads `<status path>?json&full` over
 * FastCGI on localhost and prints one CloudWatch embedded metric format line
 * per read: the awslogs driver ships it and CloudWatch extracts the metrics,
 * without an agent or any IAM permission.
 *
 * - The read itself occupies a worker: it is subtracted from the active
 *   processes and from the accepted connections.
 * - The counters of the status page (accepted connections, max children
 *   reached, slow requests) are published as the increase since the last read.
 * - Nothing is printed when php-fpm doesn't answer (scheduler and deployment
 *   hook tasks, where the php-fpm container runs another command).
 *
 * No `${` in this script: it is a TypeScript template literal.
 */
export const PHP_FPM_METRICS_COLLECTOR = `
$namespace = getenv('TM_FPM_METRICS_NAMESPACE') ?: 'TM/PhpFpm';
$service = getenv('TM_FPM_METRICS_SERVICE') ?: 'php-fpm';
$interval = max(5, (int) (getenv('TM_FPM_METRICS_INTERVAL') ?: 20));
$maxChildren = (int) getenv('TM_FPM_METRICS_MAX_CHILDREN');
$path = getenv('TM_FPM_METRICS_STATUS_PATH') ?: '/fpm-status';
$target = getenv('TM_FPM_METRICS_TARGET') ?: '127.0.0.1:9000';

if (function_exists('pcntl_async_signals')) {
    pcntl_async_signals(true);
    pcntl_signal(SIGTERM, function () { exit(0); });
}

putenv('SCRIPT_NAME=' . $path);
putenv('SCRIPT_FILENAME=' . $path);
putenv('QUERY_STRING=json&full');
putenv('REQUEST_METHOD=GET');
$command = 'cgi-fcgi -bind -connect ' . escapeshellarg($target) . ' 2>/dev/null';
$counters = ['AcceptedConnections' => 'accepted conn', 'MaxChildrenReached' => 'max children reached', 'SlowRequests' => 'slow requests'];
$previous = null;

while (true) {
    $raw = (string) shell_exec($command);
    $start = strpos($raw, '{');
    $status = $start === false ? null : json_decode(substr($raw, $start), true);

    if (is_array($status) && isset($status['active processes'])) {
        $active = max(0, (int) $status['active processes'] - 1);
        $values = [
            'ActiveProcesses' => [$active, 'Count'],
            'IdleProcesses' => [(int) $status['idle processes'], 'Count'],
            'TotalProcesses' => [(int) $status['total processes'], 'Count'],
            'ListenQueue' => [(int) $status['listen queue'], 'Count'],
        ];
        if ($maxChildren > 0) {
            $values['MaxChildren'] = [$maxChildren, 'Count'];
            $values['PoolUtilization'] = [round(100 * $active / $maxChildren, 2), 'Percent'];
        }

        $current = [];
        foreach ($counters as $name => $key) {
            $current[$name] = (int) ($status[$key] ?? 0);
        }
        if ($previous !== null) {
            foreach ($current as $name => $value) {
                $delta = $value - $previous[$name];
                if ($delta < 0) {
                    $delta = $value;
                }
                if ($name === 'AcceptedConnections') {
                    $delta = max(0, $delta - 1);
                }
                $values[$name] = [$delta, 'Count'];
            }
        }
        $previous = $current;

        $memory = [];
        foreach (($status['processes'] ?? []) as $process) {
            $bytes = (int) ($process['last request memory'] ?? 0);
            if ($bytes > 0) {
                $memory[] = $bytes;
            }
        }
        if ($memory) {
            $values['WorkerMemoryAverage'] = [(int) (array_sum($memory) / count($memory)), 'Bytes'];
            $values['WorkerMemoryMaximum'] = [max($memory), 'Bytes'];
        }

        $definitions = [];
        $document = ['Service' => $service];
        foreach ($values as $name => $value) {
            $definitions[] = ['Name' => $name, 'Unit' => $value[1]];
            $document[$name] = $value[0];
        }
        $document['_aws'] = [
            'Timestamp' => (int) round(microtime(true) * 1000),
            'CloudWatchMetrics' => [['Namespace' => $namespace, 'Dimensions' => [['Service']], 'Metrics' => $definitions]],
        ];
        echo json_encode($document), PHP_EOL;
    }

    sleep($interval);
}
`;
